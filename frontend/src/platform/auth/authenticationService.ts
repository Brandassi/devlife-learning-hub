import { persistenceConfig } from "../../persistence/config";
import { adoptFirebaseSession, adoptLocalSession, adoptSession } from "./sessionService";
import { authenticateLocal } from "./localAccounts";
import { ApiError, api } from "./authClient";
import type { AuthSession, SessionBody } from "./authTypes";
import { queueFlash } from "../notifications/notify";
import { fullName } from "../identity/identity";
import { destinationAfterSignIn } from "../experience/experienceMode";

// Signing in and creating accounts. The password goes to the server once, over
// the bridge on this machine, and is never kept: what comes back is a session
// token, and the server keeps only a BCrypt hash of the password.

export interface SignInInput {
  identifier: string;
  password: string;
  remember: boolean;
}

export interface RegistrationInput {
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface BootstrapInput {
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

type Opened = SessionBody & { token: string };

export async function signIn(input: SignInInput): Promise<AuthSession> {
  if (persistenceConfig.mode === "firebase") {
    const { signInWithFirebase } = await import("./firebaseAuthService");
    const session = adoptFirebaseSession(await signInWithFirebase(input.identifier, input.password, input.remember));

    queueFlash({ kind: "login-success", name: session.user.firstName });

    return session;
  }

  if (persistenceConfig.mode === "local") {
    const account = await authenticateLocal(input.identifier, input.password);

    if (account === null) {
      throw new ApiError("BAD_CREDENTIALS", "Usuário ou senha incorretos.", 401);
    }

    const local = adoptLocalSession(account, input.remember);

    queueFlash({ kind: "login-success", name: local.user.firstName });

    return local;
  }

  const body = await api<Opened>("auth/login", { method: "POST", body: input, authenticated: false });
  const session = adoptSession(body, input.remember);

  queueFlash({ kind: "login-success", name: session.user.firstName });

  return session;
}

export async function registerAccount(input: RegistrationInput): Promise<AuthSession> {
  if (persistenceConfig.mode === "firebase") {
    const { registerWithFirebase } = await import("./firebaseAuthService");
    const session = adoptFirebaseSession(await registerWithFirebase(input));

    queueFlash({ kind: "registration-success", name: session.user.firstName });

    return session;
  }

  const body = await api<Opened>("auth/register", { method: "POST", body: input, authenticated: false });
  const session = adoptSession(body, false);

  queueFlash({ kind: "registration-success", name: session.user.firstName });

  return session;
}

// Whether the platform still waits for its first administrator. A server that
// cannot be asked answers null, so the login screen can say so.
export async function isBootstrapAvailable(): Promise<boolean | null> {
  // Nobody becomes an administrator by being the first to arrive: see docs/firebase.md.
  if (persistenceConfig.mode === "firebase") {
    return false;
  }

  try {
    return (await api<{ available: boolean }>("auth/bootstrap", { authenticated: false })).available;
  } catch (error) {
    if (error instanceof ApiError && error.code === "SERVER_UNREACHABLE") {
      return null;
    }

    throw error;
  }
}

export async function createBootstrapAdministrator(input: BootstrapInput): Promise<AuthSession> {
  if (persistenceConfig.mode === "firebase") {
    throw new ApiError("FORBIDDEN", "No modo Firebase o primeiro administrador é criado pelo proprietário do projeto, não pelo navegador.", 403);
  }

  const body = await api<Opened>("auth/bootstrap", { method: "POST", body: input, authenticated: false });
  const session = adoptSession(body, false);

  queueFlash({ kind: "login-success", name: fullName(session.user).split(" ")[0] });

  return session;
}

// Goes into the app, to where the role starts or where the person was heading.
// The page reloads on purpose: the app starts clean for this user, with the right
// data loaded, and nothing of a previous session left in memory.
export function enterApp(session: AuthSession, next: string | null): void {
  window.location.assign(
    destinationAfterSignIn({ role: session.user.role, permissions: new Set(session.permissions) }, next),
  );
}
