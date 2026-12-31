import {
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  verifyPasswordResetCode,
} from "firebase/auth";
import type { User as FirebaseUser } from "firebase/auth";
import { doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { PERMISSIONS } from "../identity/permissions";
import { asUserId } from "../identity/identity";
import type { User, UserRole } from "../identity/identity";
import { getFirebase } from "../firebase/firebaseApp";
import { ApiError } from "./authClient";
import type { AuthSession } from "./authTypes";
import { checkStrongPassword } from "./formRules";

// Accounts on Firebase Authentication, profiles and roles on Cloud Firestore.
//
//   Firebase Auth      who the person is (e-mail and password, session kept by the SDK, password reset by e-mail)
//   users/{uid}        the profile: name, username, phone, role, status (written by the person at sign-up as a STUDENT,
//                      changed afterwards only by an administrator: see firestore.rules)
//   usernames/{name}   claims a username so two accounts cannot share it (it holds no e-mail)
//
// The Spark plan has no Cloud Functions, so nothing here can create *another* person's account or set a custom claim:
// people create their own account (always a student) and an administrator changes roles and status afterwards. The
// first administrator is made once, out of band, with scripts/firebase/grantRole.mjs (docs/firebase.md).

const PROFILE_CACHE_KEY = "devlife.auth.firebase-profile.v1";
const ROLES: readonly UserRole[] = ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"];

export interface RegistrationFields {
  firstName: string;
  lastName: string;
  username: string;
  phone?: string;
  email: string;
  password: string;
}

const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);

export function profileToUser(uid: string, data: Record<string, unknown>): User {
  const role = ROLES.includes(data.role as UserRole) ? (data.role as UserRole) : "STUDENT";

  return {
    id: asUserId(uid),
    firstName: text(data.firstName),
    lastName: text(data.lastName),
    username: text(data.username),
    phone: text(data.phone),
    email: text(data.email),
    role,
    status: data.status === "DISABLED" ? "DISABLED" : "ACTIVE",
    courseId: typeof data.courseId === "string" ? data.courseId : undefined,
    createdBy: typeof data.createdBy === "string" ? asUserId(data.createdBy) : null,
    createdAt: text(data.createdAt, new Date(0).toISOString()),
    updatedAt: text(data.updatedAt, new Date(0).toISOString()),
    lastLoginAt: typeof data.lastLoginAt === "string" ? data.lastLoginAt : null,
  };
}

// The last profile this browser saw, so the app can start with no connection. It only decides what the screen shows:
// the Firestore rules decide what the account may do.
function cacheProfile(user: User): void {
  try {
    window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(user));
  } catch {
    // Storage blocked: the next offline start needs the network.
  }
}

function cachedProfile(uid: string): User | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (typeof parsed === "object" && parsed !== null && (parsed as { id?: unknown }).id === uid) {
      return profileToUser(uid, parsed as Record<string, unknown>);
    }
  } catch {
    // An unreadable cache is no cache.
  }

  return null;
}

export function clearCachedProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    // Nothing to clear.
  }
}

function toSession(user: User, remember: boolean, sessionId: string): AuthSession {
  return { sessionId, user, permissions: [...PERMISSIONS], expiresAt: null, remember };
}

// What the person is told for each way Firebase says no.
export function firebaseError(error: unknown): ApiError {
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return new ApiError("BAD_CREDENTIALS", "E-mail ou senha incorretos.", 401);
    case "auth/user-disabled":
      return new ApiError("ACCOUNT_DISABLED", "Esta conta está desativada. Fale com a liderança.", 403);
    case "auth/too-many-requests":
      return new ApiError("TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);
    case "auth/network-request-failed":
      return new ApiError("SERVER_UNREACHABLE", "Sem conexão com o Firebase. Verifique a internet e tente de novo.", 0);
    case "auth/email-already-in-use":
      return new ApiError("CONFLICT", "Já existe uma conta com este e-mail.", 409, "email");
    case "auth/weak-password":
      return new ApiError("VALIDATION", "A senha é fraca. Use pelo menos 8 caracteres com letras e números.", 400, "password");
    case "auth/expired-action-code":
      return new ApiError("EXPIRED_ACTION_CODE", "Este link de redefinição expirou. Solicite um novo link.", 400);
    case "auth/invalid-action-code":
      return new ApiError("INVALID_ACTION_CODE", "Este link de redefinição é inválido ou já foi utilizado.", 400);
    case "auth/requires-recent-login":
      return new ApiError("SESSION_EXPIRED", "Por segurança, faça login novamente antes de alterar a senha.", 401);
    case "auth/operation-not-allowed":
      return new ApiError("AUTH_DISABLED", "O login por e-mail e senha não está ativado neste projeto do Firebase.", 503);
    case "permission-denied":
      return new ApiError("FORBIDDEN", "O Firestore recusou o cadastro deste perfil.", 403);
    case "resource-exhausted":
      return new ApiError("QUOTA_EXCEEDED", "A cota diária gratuita do Firebase foi atingida temporariamente. Seus dados locais continuam seguros; tente novamente mais tarde.", 429);
    default:
      return new ApiError("INTERNAL", "Não foi possível concluir a operação no Firebase. Tente novamente.", 500);
  }
}

async function loadProfile(firebaseUser: FirebaseUser): Promise<User> {
  const { db } = getFirebase();
  const reference = doc(db, "users", firebaseUser.uid);
  const snap = await getDoc(reference);

  if (snap.exists()) {
    return profileToUser(firebaseUser.uid, snap.data());
  }

  // An account made outside the app (the Firebase console, an invitation): the profile is created, as a student.
  const now = new Date().toISOString();
  const name = (firebaseUser.displayName ?? firebaseUser.email?.split("@")[0] ?? "Aluno").trim();
  const profile = {
    firstName: name || "Aluno",
    lastName: "",
    username: "",
    phone: "",
    email: firebaseUser.email ?? "",
    role: "STUDENT",
    status: "ACTIVE",
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await setDoc(reference, profile);

  return profileToUser(firebaseUser.uid, profile);
}

// Signing in ---------------------------------------------------------------------------------------------------

export async function signInWithFirebase(identifier: string, password: string, remember: boolean): Promise<AuthSession> {
  if (!identifier.includes("@")) {
    throw new ApiError("BAD_CREDENTIALS", "Entre com o e-mail da sua conta.", 400, "identifier");
  }

  const { auth, db } = getFirebase();

  try {
    // Where the SDK keeps the session; when the browser refuses (a private window) the session simply lasts as long as the page.
    await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence).catch(() => undefined);

    const credential = await signInWithEmailAndPassword(auth, identifier.trim(), password);
    const user = await loadProfile(credential.user);

    if (user.status === "DISABLED") {
      await firebaseSignOut(auth);
      throw new ApiError("ACCOUNT_DISABLED", "Esta conta está desativada. Fale com a liderança.", 403);
    }

    await updateDoc(doc(db, "users", user.id), { lastLoginAt: new Date().toISOString() }).catch(() => undefined);
    cacheProfile(user);

    return toSession(user, remember, `firebase:${user.id}`);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

const PASSWORD_RESET_MIN_DURATION_MS = 650;

async function enforceMinimumDuration(startedAt: number, minimumMs = PASSWORD_RESET_MIN_DURATION_MS): Promise<void> {
  const remaining = minimumMs - (Date.now() - startedAt);
  if (remaining <= 0) return;
  const schedule = typeof window !== "undefined" && typeof window.setTimeout === "function"
    ? window.setTimeout.bind(window)
    : setTimeout;
  await new Promise<void>((resolve) => {
    schedule(() => resolve(), remaining);
  });
}

export async function registerWithFirebase(input: RegistrationFields): Promise<AuthSession> {
  const passwordProblem = checkStrongPassword(input.password);
  if (passwordProblem) {
    throw new ApiError("VALIDATION", passwordProblem, 400, "password");
  }

  const { auth, db } = getFirebase();
  const username = input.username.trim().toLowerCase();

  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => undefined);

    const credential = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    const now = new Date().toISOString();
    const profile = {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      username,
      phone: (input.phone ?? "").trim(),
      email: input.email.trim(),
      role: "STUDENT",
      status: "ACTIVE",
      createdBy: null,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
    const batch = writeBatch(db);

    // The username claim and the profile are written together: a taken username fails the whole batch.
    batch.set(doc(db, "usernames", username), { uid: credential.user.uid, claimedAt: now });
    batch.set(doc(db, "users", credential.user.uid), profile);

    try {
      await batch.commit();
    } catch (error) {
      // The e-mail account was made but the profile was not: do not leave a half account behind.
      await deleteUser(credential.user).catch(() => firebaseSignOut(auth));

      if ((error as { code?: string } | null)?.code === "permission-denied") {
        throw new ApiError("CONFLICT", "Este nome de usuário já está em uso.", 409, "username");
      }

      throw error;
    }

    const user = profileToUser(credential.user.uid, profile);

    cacheProfile(user);

    return toSession(user, true, `firebase:${user.id}`);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const startedAt = Date.now();
  const trimmed = email.trim();
  const { auth } = getFirebase();
  const continueOrigin =
    typeof window !== "undefined" && window.location?.origin ? window.location.origin : null;

  try {
    if (continueOrigin) {
      try {
        await sendPasswordResetEmail(auth, trimmed, {
          url: `${continueOrigin}/login?reset=1`,
          handleCodeInApp: false,
        });
      } catch (continueError) {
        const continueCode = (continueError as { code?: string } | null)?.code;
        if (
          continueCode === "auth/unauthorized-continue-uri" ||
          continueCode === "auth/invalid-continue-uri" ||
          continueCode === "auth/missing-continue-uri"
        ) {
          await sendPasswordResetEmail(auth, trimmed);
        } else {
          throw continueError;
        }
      }
    } else {
      await sendPasswordResetEmail(auth, trimmed);
    }
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;

    // Said the same way and with the same minimum duration whether the address has an account or not.
    if (code === "auth/user-not-found" || code === "auth/invalid-email") {
      await enforceMinimumDuration(startedAt);
      return;
    }

    await enforceMinimumDuration(startedAt);
    throw firebaseError(error);
  }

  await enforceMinimumDuration(startedAt);
}

export async function verifyResetCode(oobCode: string): Promise<string> {
  const trimmed = oobCode.trim();
  if (!trimmed) {
    throw new ApiError(
      "INVALID_ACTION_CODE",
      "Este link de redefinição é inválido ou já foi utilizado.",
      400,
    );
  }

  try {
    return await verifyPasswordResetCode(getFirebase().auth, trimmed);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

export async function confirmResetPassword(oobCode: string, newPassword: string): Promise<void> {
  const trimmed = oobCode.trim();
  if (!trimmed) {
    throw new ApiError(
      "INVALID_ACTION_CODE",
      "Este link de redefinição é inválido ou já foi utilizado.",
      400,
    );
  }

  const passwordProblem = checkStrongPassword(newPassword);
  if (passwordProblem) {
    throw new ApiError("VALIDATION", passwordProblem, 400, "password");
  }

  const { auth } = getFirebase();
  try {
    await confirmPasswordReset(auth, trimmed, newPassword);
    clearCachedProfile();
    await firebaseSignOut(auth).catch(() => undefined);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

export async function changeAuthenticatedPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!currentPassword) {
    throw new ApiError("VALIDATION", "Informe sua senha atual.", 400, "currentPassword");
  }
  if (newPassword === currentPassword) {
    throw new ApiError(
      "VALIDATION",
      "A nova senha deve ser diferente da senha atual.",
      400,
      "newPassword",
    );
  }
  const passwordProblem = checkStrongPassword(newPassword);
  if (passwordProblem) {
    throw new ApiError("VALIDATION", passwordProblem, 400, "newPassword");
  }

  const { auth, db } = getFirebase();
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new ApiError(
      "SESSION_EXPIRED",
      "Sua sessão expirou. Faça login novamente antes de alterar a senha.",
      401,
    );
  }

  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  try {
    await reauthenticateWithCredential(currentUser, credential);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      throw new ApiError("BAD_CREDENTIALS", "A senha atual está incorreta.", 401, "currentPassword");
    }
    throw error instanceof ApiError ? error : firebaseError(error);
  }

  try {
    await updatePassword(currentUser, newPassword);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }

  await updateDoc(doc(db, "users", currentUser.uid), {
    updatedAt: new Date().toISOString(),
  }).catch(() => undefined);
}

export async function signOutOfFirebase(): Promise<void> {
  clearCachedProfile();
  await firebaseSignOut(getFirebase().auth);
}

// Starting up -----------------------------------------------------------------------------------------------------

export type RestoreOutcome =
  | { kind: "signed-out" }
  | { kind: "authenticated"; session: AuthSession }
  | { kind: "disabled" }
  | { kind: "unreachable"; message: string };

export async function restoreFirebaseSession(): Promise<RestoreOutcome> {
  const { auth } = getFirebase();

  await auth.authStateReady();

  const current = auth.currentUser;

  if (current === null) {
    clearCachedProfile();

    return { kind: "signed-out" };
  }

  try {
    const user = await loadProfile(current);

    if (user.status === "DISABLED") {
      await signOutOfFirebase();

      return { kind: "disabled" };
    }

    cacheProfile(user);

    return { kind: "authenticated", session: toSession(user, true, `firebase:${user.id}`) };
  } catch (error) {
    const cached = cachedProfile(current.uid);
    const code = (error as { code?: string } | null)?.code;

    // No connection: the app opens on what this browser holds, as it does for every other mode.
    if (cached !== null && (code === "unavailable" || code === "deadline-exceeded" || !navigator.onLine)) {
      return { kind: "authenticated", session: toSession(cached, true, `firebase:${cached.id}`) };
    }

    return { kind: "unreachable", message: "Não foi possível ler o seu perfil no Firebase. Verifique a conexão e tente de novo." };
  }
}

// Watching ---------------------------------------------------------------------------------------------------------

// Somebody else signed in or out in another tab, or an administrator changed this account: the page starts again, so
// nothing of the previous session (and no write it still had pending) can be attributed to whoever is there now.
export function watchFirebaseAccount(
  uid: string,
  role: UserRole,
  onDisabled: () => void,
  onSignedOut?: () => void,
): () => void {
  const { auth, db } = getFirebase();
  const stopAuth = onAuthStateChanged(auth, (user) => {
    if (user === null) {
      if (onSignedOut) {
        onSignedOut();
      } else {
        window.location.reload();
      }
      return;
    }
    if (user.uid !== uid) {
      window.location.reload();
    }
  });
  const stopProfile = onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      if (!snap.exists() || snap.metadata.fromCache) {
        return;
      }

      const next = profileToUser(uid, snap.data());

      if (next.status === "DISABLED") {
        onDisabled();
      } else if (next.role !== role) {
        window.location.reload();
      }
    },
    () => undefined,
  );

  return () => {
    stopAuth();
    stopProfile();
  };
}
