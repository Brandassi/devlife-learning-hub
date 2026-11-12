import { getCurrentDeviceId, subscribeToDevices } from "../device/deviceStore";
import { LOCAL_USER_ID, asSessionId } from "./identity";
import type { PlatformSession, SessionProvider } from "./identity";

// The platform session: who is asking, on which device. Everything that needs to
// know who is acting (the synchronization audit, the Sync Center's permission
// checks, the route guard) asks here and nothing else.
//
// Until a provider is installed nobody is signed in, and the session says so: no
// user, no permissions. platform/auth installs the provider that reads the
// signed-in user, at start-up, before anything asks.

const startedAt = new Date().toISOString();

const signedOutProvider: SessionProvider = {
  current(): PlatformSession {
    const deviceId = getCurrentDeviceId();

    return {
      id: asSessionId(`signed-out:${deviceId}`),
      user: null,
      userId: LOCAL_USER_ID,
      role: "STUDENT",
      permissions: new Set(),
      deviceId,
      authentication: "none",
      startedAt,
      expiresAt: null,
    };
  },
  subscribe: subscribeToDevices,
};

let provider: SessionProvider = signedOutProvider;

export function getPlatformSession(): PlatformSession {
  return provider.current();
}

export function subscribeToPlatformSession(listener: () => void): () => void {
  return provider.subscribe(listener);
}

// The seam that connects the session to the signed-in user.
export function setSessionProvider(next: SessionProvider): void {
  provider = next;
}
