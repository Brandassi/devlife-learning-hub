import { flushLearningEvents } from "../../persistence/learningEventDispatcher";
import { setRequestAuth } from "../../persistence/requestAuth";
import { PERMISSIONS } from "../identity/permissions";
import { getCurrentDeviceId } from "../device/deviceStore";
import { asSessionId, asUserId } from "../identity/identity";
import type { PlatformSession, SessionProvider } from "../identity/identity";
import { setSessionProvider } from "../identity/session";
import { queueFlash } from "../notifications/notify";
import { ApiError, api, deviceHeaders, setSessionRejectionHandler } from "./authClient";
import type { AuthSession, AuthState, SessionBody } from "./authTypes";
import { clearToken, readToken, writeToken } from "./tokenStore";

// The session of the person using this browser, as the server knows it.
//
// The browser holds a token and a copy of what the server answered about it: who
// the user is and what they may do. The copy is only what to show; each request
// is checked again by the server, and the server ends a session (a disabled user,
// a changed role or password, an expired one) without asking the browser.
//
//   restoreSession  at start-up: a token from an earlier visit is still good?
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

function resolveUserRole(userId: string, serverRole: AuthSession["user"]["role"]): AuthSession["user"]["role"] {
  try {
    const raw = window.localStorage.getItem("devlife.user_roles.v1");
    const map: unknown = raw ? JSON.parse(raw) : null;
    if (map && typeof map === "object" && !Array.isArray(map)) {
      const override = (map as Record<string, string>)[userId];
      if (override === "MANAGER") {
        return "MANAGER";
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  return serverRole === "MANAGER" ? "MANAGER" : "ADMIN";
}

function toSession(body: SessionBody, remember: boolean): AuthSession {
  const effectiveRole = resolveUserRole(body.user.id, body.user.role);
  return {
    sessionId: body.sessionId,
    user: { ...body.user, role: effectiveRole },
    permissions: body.permissions,
    expiresAt: body.expiresAt,
    remember,
  };
}

// Start-up ---------------------------------------------------------------------------

export async function restoreSession(): Promise<AuthState> {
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
  if (state.status !== "authenticated") {
    return;
  }

  try {
    const body = await api<SessionBody>("auth/session");

    set({ status: "authenticated", session: toSession(body, state.session.remember) });
  } catch {
    // Not reachable yet (the poller will tell us), or rejected (expireSession already ran).
  }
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

// The server turned the session down. The page reloads at /login (a clean start,
// with no data of this session in memory) and says why there.
function expireSession(): void {
  if (state.status !== "authenticated") {
    return;
  }

  clearToken();
  queueFlash({ kind: "session-expired" });
  set({ status: "anonymous", expired: true });
  goToLogin();
}

export async function signOut(): Promise<void> {
  // What the learner did and the bridge has not heard yet goes first (a moment, no more: leaving is never held up).
  await Promise.race([flushLearningEvents().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 1_500))]);

  try {
    await api("auth/logout", { method: "POST" });
  } catch {
    // The token is dropped here either way; the server's session ends on its own.
  }

  clearToken();
  set({ status: "anonymous", expired: false });
  goToLogin();
}

// Asks the server now and then whether the session still stands, so a user who
// was disabled is let out at once and not at their next click.
let watching = false;

export function startSessionWatch(): void {
  if (watching) {
    return;
  }

  watching = true;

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
          user: {
            ...state.session.user,
            role: state.session.user.role === "MANAGER" ? "MANAGER" : "ADMIN",
          },
          userId: asUserId(state.session.user.id),
          role: state.session.user.role === "MANAGER" ? "MANAGER" : "ADMIN",
          permissions: new Set([...PERMISSIONS, ...state.session.permissions]),
          deviceId,
          authentication: "credentials",
          startedAt: new Date().toISOString(),
          expiresAt: state.session.expiresAt,
        }
      : {
          id: asSessionId(`signed-out:${deviceId}`),
          user: null,
          userId: asUserId("anonymous"),
          role: "ADMIN",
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
setSessionProvider(authenticatedProvider);
setSessionRejectionHandler(expireSession);
setRequestAuth({
  headers(): Record<string, string> {
    const stored = readToken();

    return stored
      ? { Authorization: `Bearer ${stored.token}`, ...deviceHeaders() }
      : {};
  },
  onRejected: () => expireSession(),
});
