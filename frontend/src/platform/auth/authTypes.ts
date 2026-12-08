import type { User } from "../identity/identity";

// What the server says about a signed-in user and the session that proves it.
export interface AuthSession {
  sessionId: string;
  user: User;
  // Granted by the server; the browser derives nothing from the role.
  permissions: string[];
  expiresAt: string | null;
  remember: boolean;
}

export type AuthState =
  // The session is being checked with the server.
  | { status: "loading" }
  // Nobody is signed in. `expired`: someone was, and the server ended the session.
  | { status: "anonymous"; expired: boolean }
  | { status: "authenticated"; session: AuthSession }
  // The server could not be asked: without it nobody can be let in.
  | { status: "unreachable"; message: string };

// The server's answer to login, register, bootstrap and session.
export interface SessionBody {
  token?: string;
  sessionId: string;
  expiresAt: string;
  remember?: boolean;
  user: User;
  permissions: string[];
}
