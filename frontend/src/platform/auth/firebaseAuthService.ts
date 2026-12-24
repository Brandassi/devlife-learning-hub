import {
  browserLocalPersistence,
  browserSessionPersistence,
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
} from "firebase/auth";
import type { User as FirebaseUser } from "firebase/auth";
import { doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { PERMISSIONS } from "../identity/permissions";
import { asUserId } from "../identity/identity";
import type { User, UserRole } from "../identity/identity";
import { getFirebase } from "../firebase/firebaseApp";
import { ApiError } from "./authClient";
import type { AuthSession } from "./authTypes";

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

export const ACCOUNT_DISABLED_MESSAGE = "Esta conta foi desativada. Entre em contato com a administração.";

export interface RegistrationFields {
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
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
      return new ApiError("ACCOUNT_DISABLED", ACCOUNT_DISABLED_MESSAGE, 403);
    case "auth/too-many-requests":
      return new ApiError("TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);
    case "auth/network-request-failed":
      return new ApiError("SERVER_UNREACHABLE", "Sem conexão com o Firebase. Verifique a internet e tente de novo.", 0);
    case "auth/email-already-in-use":
      return new ApiError("CONFLICT", "Este e-mail já está cadastrado. Use “Entrar” ou “Esqueci minha senha”.", 409, "email");
    case "auth/weak-password":
      return new ApiError("VALIDATION", "A senha é fraca. Use pelo menos 8 caracteres.", 400, "password");
    case "auth/operation-not-allowed":
      return new ApiError("AUTH_DISABLED", "O login por e-mail e senha não está ativado neste projeto do Firebase.", 503);
    case "permission-denied":
      return new ApiError("FORBIDDEN", "O Firestore recusou o cadastro deste perfil.", 403);
    default:
      return new ApiError("INTERNAL", error instanceof Error ? error.message : "Não foi possível falar com o Firebase.", 500);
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
      throw new ApiError("ACCOUNT_DISABLED", ACCOUNT_DISABLED_MESSAGE, 403);
    }

    await updateDoc(doc(db, "users", user.id), { lastLoginAt: new Date().toISOString() }).catch(() => undefined);
    cacheProfile(user);

    return toSession(user, remember, `firebase:${user.id}`);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

// What the Firestore rules accept for a profile: checked before the account is made, so a rule can only refuse a
// registration for a taken username (the one thing the browser cannot know) and no half account is made for the rest.
export function checkRegistration(input: RegistrationFields): ApiError | null {
  const tooLong = (value: string, max: number): boolean => value.trim().length > max;

  if (tooLong(input.firstName, 80)) return new ApiError("VALIDATION", "O nome pode ter no máximo 80 caracteres.", 400, "firstName");
  if (tooLong(input.lastName, 80)) return new ApiError("VALIDATION", "O sobrenome pode ter no máximo 80 caracteres.", 400, "lastName");
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(input.username.trim().toLowerCase())) {
    return new ApiError("VALIDATION", "Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.", 400, "username");
  }
  if (tooLong(input.phone, 30)) return new ApiError("VALIDATION", "O telefone pode ter no máximo 30 caracteres.", 400, "phone");
  if (tooLong(input.email, 200)) return new ApiError("VALIDATION", "O e-mail pode ter no máximo 200 caracteres.", 400, "email");

  return null;
}

const PROFILE_WRITE_TIMEOUT_MS = 20_000;

// A Firestore write waits for the connection instead of failing, so without a limit the person would wait forever.
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "deadline-exceeded" })), ms);

    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// Signing up: the Firebase account and the profile (with the username claim) belong together. When the profile cannot
// be written the account is deleted again, so the e-mail is free for a correct second attempt; the phone is optional.
export async function registerWithFirebase(input: RegistrationFields): Promise<AuthSession> {
  const { auth, db } = getFirebase();
  const username = input.username.trim().toLowerCase();
  const invalid = checkRegistration(input);

  if (invalid !== null) {
    throw invalid;
  }

  try {
    await setPersistence(auth, browserSessionPersistence).catch(() => undefined);

    const credential = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    const now = new Date().toISOString();
    const profile = {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      username,
      phone: input.phone.trim(),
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
      await withTimeout(batch.commit(), PROFILE_WRITE_TIMEOUT_MS);
    } catch (error) {
      // The e-mail account was made but the profile was not: do not leave a half account behind.
      await deleteUser(credential.user).catch(() => firebaseSignOut(auth));

      if ((error as { code?: string } | null)?.code === "permission-denied") {
        throw new ApiError("CONFLICT", "Este nome de usuário já está em uso. Escolha outro.", 409, "username");
      }

      throw new ApiError("NETWORK_ERROR", "Não foi possível concluir o cadastro agora. Verifique a conexão e tente de novo.", 0);
    }

    const user = profileToUser(credential.user.uid, profile);

    cacheProfile(user);

    return toSession(user, false, `firebase:${user.id}`);
  } catch (error) {
    throw error instanceof ApiError ? error : firebaseError(error);
  }
}

// What the person is told when asking for the reset e-mail fails (an unknown address is not a failure: see below).
export function passwordResetFailure(error: unknown): ApiError {
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : "";

  switch (code) {
    case "auth/invalid-email":
      return new ApiError("VALIDATION", "Informe um e-mail válido.", 400, "email");
    case "auth/too-many-requests":
      return new ApiError("TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);
    case "auth/network-request-failed":
      return new ApiError("NETWORK_ERROR", "Sem conexão com o Firebase. Verifique a internet e tente de novo.", 0);
    default:
      return firebaseError(error);
  }
}

// The reset e-mail's button ("Continuar") brings the person back to the DevLife login. The address must be among the
// project's authorized domains in the Firebase console (localhost and the project's own domains already are).
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(getFirebase().auth, email.trim(), {
      url: `${window.location.origin}/login?reset=1`,
      handleCodeInApp: false,
    });
  } catch (error) {
    // Said the same way whether the address has an account or not: nobody learns who is registered.
    if ((error as { code?: string } | null)?.code === "auth/user-not-found") {
      return;
    }

    throw passwordResetFailure(error);
  }
}

// What the person is told when changing their own password fails.
function passwordChangeError(error: unknown): ApiError {
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : "";

  switch (code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return new ApiError("BAD_CREDENTIALS", "A senha atual está incorreta.", 401, "currentPassword");
    case "auth/weak-password":
      return new ApiError("VALIDATION", "A nova senha é fraca. Use pelo menos 8 caracteres.", 400, "password");
    case "auth/too-many-requests":
      return new ApiError("TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);
    case "auth/network-request-failed":
      return new ApiError("NETWORK_ERROR", "Sem conexão com o Firebase. Verifique a internet e tente de novo.", 0);
    case "auth/requires-recent-login":
      return new ApiError("REAUTH_REQUIRED", "Por segurança, saia e entre de novo na sua conta antes de trocar a senha.", 401);
    default:
      return firebaseError(error);
  }
}

// The signed-in person changes their own password: the current one is checked again first (reauthentication), and the
// passwords are used exactly as typed, spaces included.
export async function changeOwnFirebasePassword(currentPassword: string, newPassword: string): Promise<void> {
  const user = getFirebase().auth.currentUser;

  if (user === null || !user.email) {
    throw new ApiError("UNAUTHENTICATED", "Entre novamente para continuar.", 401);
  }

  if (currentPassword === "") {
    throw new ApiError("VALIDATION", "Informe a senha atual.", 400, "currentPassword");
  }

  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
    await updatePassword(user, newPassword);
  } catch (error) {
    throw passwordChangeError(error);
  }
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
export function watchFirebaseAccount(uid: string, role: UserRole, onDisabled: () => void): () => void {
  const { auth, db } = getFirebase();
  const stopAuth = onAuthStateChanged(auth, (user) => {
    if (user?.uid !== uid) {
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
