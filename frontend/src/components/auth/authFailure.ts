export type AuthFailureKind = "credential" | "blocked" | "offline" | "other";

// Which kind of failure a sign-in error is, so the person can tell a wrong password from a blocked account from no internet.
export function classifyAuthFailure(code: string | undefined): AuthFailureKind {
  switch (code) {
    case "BAD_CREDENTIALS":
      return "credential";
    case "ACCOUNT_DISABLED":
      return "blocked";
    case "SERVER_UNREACHABLE":
    case "NETWORK_ERROR":
      return "offline";
    default:
      return "other";
  }
}
