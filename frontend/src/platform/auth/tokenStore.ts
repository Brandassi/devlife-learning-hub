// The session token: the only credential the browser keeps. It is a random value
// the server issued, not the password, and the server stores only its hash.
//
// "Remember session" decides where it lives: in localStorage it survives closing
// the browser, in sessionStorage only the tab (and, either way, a page refresh).
// Only this one key is ever touched: the learner's data shares this storage.

const KEY = "devlife.auth.token.v1";

export interface StoredToken {
  token: string;
  remember: boolean;
}

function read(storage: Storage): string | null {
  try {
    return storage.getItem(KEY);
  } catch {
    return null;
  }
}

export function readToken(): StoredToken | null {
  const remembered = read(window.localStorage);

  if (remembered) {
    return { token: remembered, remember: true };
  }

  const temporary = read(window.sessionStorage);

  return temporary ? { token: temporary, remember: false } : null;
}

export function writeToken(token: string, remember: boolean): void {
  clearToken();

  try {
    (remember ? window.localStorage : window.sessionStorage).setItem(KEY, token);
  } catch {
    // Storage blocked: the session lasts until the page closes, and no longer.
  }
}

export function clearToken(): void {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      storage.removeItem(KEY);
    } catch {
      // Nothing to remove from storage that cannot be read.
    }
  }
}
