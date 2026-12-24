// Where the person was going when the login stopped them, and where they go after signing in.
//
// The destination travels in the `next` parameter of /login as the full path: route, query and hash
// (/concept/java-vars?tab=revisao#notas). Coming back, it is only followed when it is a path of THIS app: anything
// that would leave it (https://…, //host, /\host, a javascript: URL) is ignored and the person goes to the role's
// starting point. This is the guard against an open redirect: a link such as /login?next=https://evil.example must
// never take somebody there after they typed their password.

const BASE = "http://devlife.invalid";
const MAX_LENGTH = 2048;
const LOGIN_PATH = "/login";

// The path, query and hash of a router location, as one string.
export function fullPathOf(location: { pathname: string; search: string; hash: string }): string {
  return `${location.pathname}${location.search}${location.hash}`;
}

// The destination as an internal path ("/…" with its query and hash), or null when it is missing or not safe.
export function safeInternalPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw === "" || raw.length > MAX_LENGTH || !raw.startsWith("/")) {
    return null;
  }

  // Control characters and backslashes are how a "/" path is made to mean "//host" in a browser.
  if (raw.startsWith("//") || [...raw].some((char) => char === "\\" || char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) {
    return null;
  }

  try {
    const url = new URL(raw, BASE);

    if (url.origin !== BASE || url.pathname === LOGIN_PATH || url.pathname.startsWith(`${LOGIN_PATH}/`)) {
      return null;
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

// The address of the login page that brings the person back to `path` afterwards; the plain login when there is
// nowhere to go back to.
export function loginAddressFor(path: string): string {
  const safe = safeInternalPath(path);

  return safe === null || safe === "/" ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(safe)}`;
}
