// How requests to the bridge prove who sends them, without the persistence layer
// knowing anything about accounts: the platform (platform/auth) installs what
// adds the session token, and what to do when the server turns a request down.
//
// Also where a request says whether a person asked for it. The server lets any
// signed-in user keep the browser and MySQL in step (the automatic sync) and
// lets only an administrator push or pull on purpose (the manual intent).

export interface RequestAuth {
  // Headers that identify the signed-in user and this device.
  headers(): Record<string, string>;
  // The server answered 401: the session is gone (ended, expired, user disabled).
  onRejected(code: string | null): void;
}

let installed: RequestAuth | null = null;

export function setRequestAuth(next: RequestAuth | null): void {
  installed = next;
}

let manualDepth = 0;

export function requestHeaders(): Record<string, string> {
  return {
    ...(installed?.headers() ?? {}),
    ...(manualDepth > 0 ? { "X-DevLife-Sync-Intent": "manual" } : {}),
  };
}

export function reportRejected(status: number, code: string | null): void {
  if (status === 401) {
    installed?.onRejected(code);
  }
}

// Marks every request made while `work` runs as a person's own action.
export async function asManualSync<T>(work: () => Promise<T>): Promise<T> {
  manualDepth += 1;

  try {
    return await work();
  } finally {
    manualDepth -= 1;
  }
}
