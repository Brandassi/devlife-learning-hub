import { useSyncExternalStore } from "react";
import { getAuthState, subscribeToAuth } from "../platform/auth/sessionService";
import type { AuthState } from "../platform/auth/authTypes";
import { experienceModeFor } from "../platform/experience/experienceMode";
import type { ExperienceMode } from "../platform/experience/experienceMode";
import type { PlatformSession } from "../platform/identity/identity";
import { can } from "../platform/identity/permissions";
import type { Permission } from "../platform/identity/permissions";
import { getPlatformSession, subscribeToPlatformSession } from "../platform/identity/session";

// Who is using the app, read from the platform session: the one place that knows.
export function usePlatformSession(): PlatformSession {
  return useSyncExternalStore(subscribeToPlatformSession, getPlatformSession);
}

export function useAuthState(): AuthState {
  return useSyncExternalStore(subscribeToAuth, getAuthState);
}

export interface Auth {
  session: PlatformSession;
  signedIn: boolean;
  // The experience this person gets; null when nobody is signed in.
  mode: ExperienceMode | null;
  can: (permission: Permission) => boolean;
}

export function useAuth(): Auth {
  const session = usePlatformSession();
  const signedIn = session.authentication === "credentials";

  return {
    session,
    signedIn,
    mode: signedIn ? experienceModeFor(session.role) : null,
    can: (permission) => can(session, permission),
  };
}
