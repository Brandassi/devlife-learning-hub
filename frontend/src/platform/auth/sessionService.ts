import { persistenceConfig } from "../../persistence/config";
import { flushLearningEvents } from "../../persistence/learningEventDispatcher";
import { setRequestAuth } from "../../persistence/requestAuth";
import { permissionsFor } from "../identity/permissions";
import { getCurrentDeviceId } from "../device/deviceStore";
import { asSessionId, asUserId } from "../identity/identity";
import type { PlatformSession, SessionProvider } from "../identity/identity";
import { setSessionProvider } from "../identity/session";
import { queueFlash } from "../notifications/notify";
import {
  ApiError,
  api,
  deviceHeaders,
  notifyCrossTabLogout,
  setSessionRejectionHandler,
  subscribeToCrossTabLogout,
  type CrossTabLogoutReason,
} from "./authClient";
import type { AuthSession, AuthState, SessionBody } from "./authTypes";
import { findLocalAccount } from "./localAccounts";
import type { LocalAccount } from "./localAccounts";
import { clearLocalSession, readLocalSession, writeLocalSession } from "./localSessionStore";
import { clearToken, readToken, writeToken } from "./tokenStore";

// The session of the person using this browser, as the server knows it.
//
// The browser holds a token and a copy of what the server answered about it: who
// the user is and what they may do. The copy is only what to show; each request
// is checked again by the server, and the server ends a session (a disabled user,
// a changed role or password, an expired one) without asking the browser.
//
//   restoreSession  at start-up: a token from an earlier visit is still good? (local mode: a saved local session)
//   adoptSession    after signing in or creating an account
//   expireSession   the server turned the session down: say so and go to /login
//   signOut         the person leaves

const WATCH_EVERY_MS = 60_000;

let state: AuthState = { status: "loading" };
const listeners = new Set<() => void>();

function set(next: AuthState): void {
  state = next;
  built = null;
  listeners.forEach((listener) => listener());
}

export function getAuthState(): AuthState {
  return state;
}

function subscribeToAuth(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function toSession(body: SessionBody, remember: boolean): AuthSession {
  try {
    window.localStorage.removeItem("devlife.user_roles.v1");
  } catch {
    // Ignore
  }
  return {
    sessionId: body.sessionId,
    user: body.user,
    permissions: body.permissions,
    expiresAt: body.expiresAt,
    remember,
  };
}

// Start-up ---------------------------------------------------------------------------

function localAuthSession(account: LocalAccount, remember: boolean): AuthSession {
  return {
    sessionId: `local:${account.user.username}`,
    user: { ...account.user, lastLoginAt: new Date().toISOString() },
    permissions: account.permissions,
    expiresAt: null,
    remember,
  };
}

export async function restoreSession(): Promise<AuthState> {
  if (persistenceConfig.mode === "firebase") {
    // Imported on use: the Firebase SDK is not part of what a local or MySQL build runs.
    const { restoreFirebaseSession } = await import("./firebaseAuthService");
    const outcome = await restoreFirebaseSession();

    switch (outcome.kind) {
      case "authenticated":
        set({ status: "authenticated", session: outcome.session });
        break;
      case "disabled":
        queueFlash({ kind: "session-expired" });
        set({ status: "anonymous", expired: true });
        break;
      case "unreachable":
        set({ status: "unreachable", message: outcome.message });
        break;
      default:
        set({ status: "anonymous", expired: false });
    }

    return state;
  }

  if (persistenceConfig.mode === "local") {
    // Nobody is let in by themselves: only a session saved when somebody signed in is restored.
    const stored = readLocalSession();
    const account = stored ? findLocalAccount(stored.username) : null;

    if (stored === null || account === null) {
      clearLocalSession();
      set({ status: "anonymous", expired: false });

      return state;
    }

    set({ status: "authenticated", session: localAuthSession(account, stored.remember) });

    return state;
  }

  const stored = readToken();

  if (stored === null) {
    set({ status: "anonymous", expired: false });

    return state;
  }

  try {
    const body = await api<SessionBody>("auth/session");

    set({ status: "authenticated", session: toSession(body, stored.remember) });
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      clearToken();
      set({ status: "anonymous", expired: true });
    } else {
      set({
        status: "unreachable",
        message: error instanceof Error ? error.message : "O servidor não respondeu.",
      });
    }
  }

  return state;
}

// After an outage: asks the server whether the session this browser holds still
// stands. Only a server that answers and turns it down ends the session (api()
// does that on a 401); an unreachable or failing server changes nothing.
export async function revalidateSession(): Promise<void> {
  if (persistenceConfig.mode === "local" || persistenceConfig.mode === "firebase" || state.status !== "authenticated") {
    return;
  }

  try {
    const body = await api<SessionBody>("auth/session");

    set({ status: "authenticated", session: toSession(body, state.session.remember) });
  } catch {
    // Not reachable yet (the poller will tell us), or rejected (expireSession already ran).
  }
}

// Firebase mode: the account Firebase Authentication accepted becomes the session.
export function adoptFirebaseSession(session: AuthSession): AuthSession {
  set({ status: "authenticated", session });

  return session;
}

// Local mode: an account whose password was checked becomes the session.
export function adoptLocalSession(account: LocalAccount, remember: boolean): AuthSession {
  writeLocalSession(account.user.username, remember);

  const session = localAuthSession(account, remember);

  set({ status: "authenticated", session });

  return session;
}

export function adoptSession(body: SessionBody & { token: string }, remember: boolean): AuthSession {
  writeToken(body.token, remember);

  const session = toSession(body, remember);

  set({ status: "authenticated", session });

  return session;
}

// Leaving --------------------------------------------------------------------------------

function goToLogin(): void {
  window.location.assign("/login");
}

function clearCachedFirebaseProfileKey(): void {
  try {
    window.localStorage.removeItem("devlife.auth.firebase-profile.v1");
  } catch {
    // Storage blocked: nothing to clear.
  }
}

export function handleRemoteLogout(reason: CrossTabLogoutReason = "signed-out"): void {
  if (state.status !== "authenticated") {
    return;
  }

  clearToken();
  clearLocalSession();
  clearCachedFirebaseProfileKey();

  if (persistenceConfig.mode === "firebase") {
    void import("./firebaseAuthService")
      .then(({ signOutOfFirebase }) => signOutOfFirebase())
      .catch(() => undefined);
  }

  queueFlash({ kind: reason });
  set({ status: "anonymous", expired: reason === "session-expired" });
  goToLogin();
}

// The server turned the session down. The page reloads at /login (a clean start,
// with no data of this session in memory) and says why there.
function expireSession(): void {
  if (state.status !== "authenticated") {
    return;
  }

  clearToken();
  notifyCrossTabLogout("session-expired");
  queueFlash({ kind: "session-expired" });
  set({ status: "anonymous", expired: true });
  goToLogin();
}

export async function signOut(): Promise<void> {
  if (persistenceConfig.mode === "firebase") {
    const { signOutOfFirebase } = await import("./firebaseAuthService");

    // What the learner did and was not sent yet goes first (never longer than a moment).
    await Promise.race([flushLearningEvents().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 1_500))]);
    await signOutOfFirebase().catch(() => undefined);
    notifyCrossTabLogout("signed-out");
    queueFlash({ kind: "signed-out" });
    set({ status: "anonymous", expired: false });
    goToLogin();

    return;
  }

  if (persistenceConfig.mode === "local") {
    clearLocalSession();
    notifyCrossTabLogout("signed-out");
    queueFlash({ kind: "signed-out" });
    set({ status: "anonymous", expired: false });
    goToLogin();

    return;
  }

  // What the learner did and the bridge has not heard yet goes first (a moment, no more: leaving is never held up).
  await Promise.race([flushLearningEvents().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 1_500))]);

  try {
    await api("auth/logout", { method: "POST" });
  } catch {
    // The token is dropped here either way; the server's session ends on its own.
  }

  clearToken();
  notifyCrossTabLogout("signed-out");
  queueFlash({ kind: "signed-out" });
  set({ status: "anonymous", expired: false });
  goToLogin();
}

// Asks the server now and then whether the session still stands, so a user who
// was disabled is let out at once and not at their next click.
let watching = false;
let crossTabSubscribed = false;

function ensureCrossTabWatch(): void {
  if (crossTabSubscribed) {
    return;
  }
  crossTabSubscribed = true;
  subscribeToCrossTabLogout((reason) => {
    handleRemoteLogout(reason);
  });
}

export function startSessionWatch(): void {
  ensureCrossTabWatch();

  if (persistenceConfig.mode === "local" || watching) {
    return;
  }

  watching = true;

  if (persistenceConfig.mode === "firebase") {
    if (state.status === "authenticated") {
      const { id, role } = state.session.user;

      void import("./firebaseAuthService").then(({ watchFirebaseAccount }) =>
        watchFirebaseAccount(
          id,
          role,
          () => {
            queueFlash({ kind: "session-expired" });
            void signOut();
          },
          () => {
            handleRemoteLogout("signed-out");
          },
        ),
      );
    }

    return;
  }

  const check = () => {
    if (state.status === "authenticated") {
      api("auth/session").catch(() => undefined);
    }
  };

  window.setInterval(check, WATCH_EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      check();
    }
  });
}

// The platform session --------------------------------------------------------------------

let built: { source: AuthState; session: PlatformSession } | null = null;

function platformSession(): PlatformSession {
  if (built?.source === state) {
    return built.session;
  }

  const deviceId = getCurrentDeviceId();
  const session: PlatformSession =
    state.status === "authenticated"
      ? {
          id: asSessionId(state.session.sessionId),
          user: state.session.user,
          userId: asUserId(state.session.user.id),
          role: state.session.user.role,
          permissions: permissionsFor(state.session.user.role, state.session.permissions),
          deviceId,
          authentication: persistenceConfig.mode === "local" ? "local" : "credentials",
          startedAt: new Date().toISOString(),
          expiresAt: state.session.expiresAt,
        }
      : {
          id: asSessionId(`signed-out:${deviceId}`),
          user: null,
          userId: asUserId("anonymous"),
          // Nobody is signed in: the least privileged role, with no permissions at all.
          role: "STUDENT",
          permissions: new Set(),
          deviceId,
          authentication: "none",
          startedAt: new Date().toISOString(),
          expiresAt: null,
        };

  built = { source: state, session };

  return session;
}

const authenticatedProvider: SessionProvider = {
  current: platformSession,
  subscribe: subscribeToAuth,
};

// Wiring: importing this module is what makes the signed-in user the platform's
// session, and lets the persistence layer prove who it is to the server.
ensureCrossTabWatch();
setSessionProvider(authenticatedProvider);
setSessionRejectionHandler(expireSession);
setRequestAuth({
  headers(): Record<string, string> {
    const stored = persistenceConfig.mode === "local" ? null : readToken();

    return stored
      ? { Authorization: `Bearer ${stored.token}`, ...deviceHeaders() }
      : {};
  },
  onRejected: () => expireSession(),
});
