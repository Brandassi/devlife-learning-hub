// Platform identity: who is using DevLife, on which device, in which session.
//
// There is one authentication system: one login page, one user database (MySQL,
// through the Java bridge), one session model. The server decides who someone is
// and what they may do; the browser only holds a session token and shows what the
// server's answer allows. What differs between people is the role, and the role
// decides the experience (see platform/experience).
//
//   User     a person with an account            (the `users` table)
//   Role     what that person may do             ADMIN | STUDENT, one per user
//   Device   a browser installation              (see platform/device)
//   Session  a user, on a device, for a while    (the server's `auth_sessions`)

declare const brand: unique symbol;

// Plain strings that cannot be mixed up: a device id is not a user id.
type Brand<Value, Name extends string> = Value & { readonly [brand]: Name };

export type UserId = Brand<string, "UserId">;
export type DeviceId = Brand<string, "DeviceId">;
export type SessionId = Brand<string, "SessionId">;

export const asUserId = (value: string): UserId => value as UserId;
export const asDeviceId = (value: string): DeviceId => value as DeviceId;
export const asSessionId = (value: string): SessionId => value as SessionId;

// The learner of a browser that has no account: the only user there is today.
export const LOCAL_USER_ID: UserId = asUserId("local");

export const USER_ROLES = ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"] as const;
export type UserRole = (typeof USER_ROLES)[number];

type UserStatus = "ACTIVE" | "DISABLED";

// An account, as the server describes it. The password hash never leaves the
// server. `createdBy` is how "only an administrator creates administrators" stays
// auditable: it is null for the bootstrap administrator and for students who
// registered themselves.
export interface User {
  id: UserId;
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  courseId?: string;
  createdBy: UserId | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export const fullName = (user: Pick<User, "firstName" | "lastName">): string =>
  `${user.firstName} ${user.lastName}`.trim();

// How the session was proven. "none": nobody is signed in.
type AuthenticationKind = "none" | "credentials" | "local";

// A permission is named like the server names it (com.devlife.auth.Permission),
// and what a session holds is what the server granted: nothing in the browser
// derives permissions from the role.
export interface PlatformSession {
  id: SessionId;
  user: User | null;
  userId: UserId;
  role: UserRole;
  permissions: ReadonlySet<string>;
  deviceId: DeviceId;
  authentication: AuthenticationKind;
  startedAt: string;
  expiresAt: string | null;
}

// Where the session comes from. The app asks the provider, never builds a
// session itself: the provider reads the signed-in user (platform/auth).
export interface SessionProvider {
  current(): PlatformSession;
  subscribe(listener: () => void): () => void;
}

// There is one login screen for every role: what differs afterwards is the
// experience, decided by the role (see platform/experience).
export const LOGIN_PATH = "/login";
