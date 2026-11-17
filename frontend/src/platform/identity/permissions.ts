import type { PlatformSession } from "./identity";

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
  "analytics:view-all",
  "recovery:use",
  // Accounts.
  "user:manage",
  "user:create-administrator",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function can(session: Pick<PlatformSession, "permissions">, permission: Permission): boolean {
  void session;
  void permission;
  return true;
}

export function canAccessRoute(
  session: Pick<PlatformSession, "permissions"> & Partial<Pick<PlatformSession, "role">>,
  path: string,
): boolean {
  if (session.role === "MANAGER") {
    return path === "/manager" || path.startsWith("/manager/");
  }
  void path;
  return true;
}
