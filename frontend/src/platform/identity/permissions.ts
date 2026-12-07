import { routePatterns } from "../../routes";
import type { PlatformSession, UserRole } from "./identity";

// What a session may do, as the server granted it. The server is the only place
// permissions are decided (com.devlife.auth.Role and Permission) and the only one
// that enforces them: each request is checked there. What the browser does with
// them is show what the server would allow and hide what it would refuse, so a
// student is not offered a button that leads to an error.
//
//   system:auto-sync   the platform keeping the browser and MySQL in step; every
//                      signed-in user, and nothing the user does
//   admin:manual-sync  a person pushing or pulling on purpose: administrators

export const PERMISSIONS = [
  // The learning experience itself.
  "learning:use",
  // Synchronization: the system's own, a person's on purpose, and the diagnostics.
  "system:auto-sync",
  "admin:manual-sync",
  "sync:view",
  // Devices: the user's own, and everyone's.
  "device:view-own",
  "device:rename-own",
  "device:view-all",
  // The synchronization audit.
  "audit:view-own",
  "audit:view-all",
  // The platform.
  "platform:view",
  // The executive panel: collaborators, their progress and feedback.
  "leadership:view",
  "analytics:view-all",
  "recovery:use",
  // Accounts.
  "user:manage",
  "user:create-administrator",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// One explicit check per role. There is no "everybody who is not a manager is an administrator": a role is what the
// server says it is, and a role the browser does not recognise is nobody's administrator.
type RoleHolder = Pick<PlatformSession, "role">;

export const isStudent = (holder: RoleHolder): boolean => holder.role === "STUDENT";
export const isManager = (holder: RoleHolder): boolean => holder.role === "MANAGER";
export const isAdmin = (holder: RoleHolder): boolean => holder.role === "ADMIN";

// What every signed-in person has: the learning experience and their own devices and audit.
const LEARNER_PERMISSIONS: readonly Permission[] = [
  "learning:use",
  "system:auto-sync",
  "device:view-own",
  "device:rename-own",
  "audit:view-own",
];

// The most a role may hold in the browser. The server grants what it grants (today every role); the session keeps only
// what both the server and this table allow, so a role never ends up with more than its row.
const ROLE_CEILING: Record<UserRole, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  MANAGER: [...LEARNER_PERMISSIONS, "leadership:view"],
  MODERATOR: LEARNER_PERMISSIONS,
  STUDENT: LEARNER_PERMISSIONS,
};

export function permissionsFor(role: UserRole, grantedByServer: readonly string[]): ReadonlySet<string> {
  const granted = new Set(grantedByServer);

  return new Set(ROLE_CEILING[role].filter((permission) => granted.has(permission)));
}

export function can(session: Pick<PlatformSession, "permissions">, permission: Permission): boolean {
  return session.permissions.has(permission);
}

// Pages that belong to the Platform Control Center: administrators only (the manager has their own page, below).
const ADMIN_ROUTES: readonly string[] = [
  routePatterns.platform,
  routePatterns.users,
  routePatterns.roles,
  routePatterns.devices,
  routePatterns.sync,
  routePatterns.recovery,
];

const isUnder = (path: string, root: string): boolean => path === root || path.startsWith(`${root}/`);

export function canAccessRoute(session: RoleHolder, path: string): boolean {
  if (isManager(session)) {
    return isUnder(path, routePatterns.manager) || path === routePatterns.glossary;
  }

  if (isAdmin(session)) {
    return true;
  }

  return !ADMIN_ROUTES.some((root) => isUnder(path, root)) && !isUnder(path, routePatterns.manager);
}
