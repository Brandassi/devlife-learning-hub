// Who is signed in, in the local mode: only the username. The account itself (role, permissions) is read from the
// catalog every time, so what is stored cannot grant anything.
//
// "Remember session" decides where it lives, as with the server's token: localStorage survives closing the
// browser, sessionStorage only the tab. Both keys are the browser's, not the learner's (see localOwnership).

const KEY = "devlife.auth.local-session.v1";

export interface StoredLocalSession {
  username: string;
  remember: boolean;
}

function read(storage: Storage): string | null {
  try {
    return storage.getItem(KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null, remember: boolean): StoredLocalSession | null {
  if (raw === null) {
    return null;
  }

  try {
    const value: unknown = JSON.parse(raw);
    const username = typeof value === "object" && value !== null ? (value as { username?: unknown }).username : null;

    return typeof username === "string" && username.trim() ? { username, remember } : null;
  } catch {
    return null;
  }
}

export function readLocalSession(): StoredLocalSession | null {
  return parse(read(window.localStorage), true) ?? parse(read(window.sessionStorage), false);
}

export function writeLocalSession(username: string, remember: boolean): void {
  clearLocalSession();

  try {
    (remember ? window.localStorage : window.sessionStorage).setItem(KEY, JSON.stringify({ username }));
  } catch {
    // Storage blocked: the session lasts until the page closes, and no longer.
  }
}

export function clearLocalSession(): void {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      storage.removeItem(KEY);
    } catch {
      // Nothing to remove from storage that cannot be read.
    }
  }
}
