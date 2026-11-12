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
  return session.permissions.has(permission);
}

// Routes ------------------------------------------------------------------------------

// What a route needs. The route guard reads this table; the server still checks
// every request the page makes, so the guard is a courtesy, not the protection.
export interface RouteRule {
  path: string;
  requires: Permission;
}

export const ROUTE_RULES: readonly RouteRule[] = [
  { path: "/", requires: "learning:use" },
  { path: "/journey", requires: "learning:use" },
  { path: "/knowledge", requires: "learning:use" },
  { path: "/knowledge-area", requires: "learning:use" },
  { path: "/concept", requires: "learning:use" },
  { path: "/graph", requires: "learning:use" },
  { path: "/review", requires: "learning:use" },
  { path: "/analytics", requires: "learning:use" },
  { path: "/timeline", requires: "learning:use" },
  { path: "/session", requires: "learning:use" },
  // The platform: administrators only.
  { path: "/platform", requires: "platform:view" },
  { path: "/platform/analytics", requires: "analytics:view-all" },
  { path: "/users", requires: "user:manage" },
  { path: "/roles", requires: "platform:view" },
  { path: "/devices", requires: "device:view-all" },
  { path: "/ownership", requires: "platform:view" },
  { path: "/sync", requires: "sync:view" },
  { path: "/recovery", requires: "recovery:use" },
];

// The most specific rule wins ("/platform/analytics" over "/platform"). A path no
// rule names is the app's not-found page: nothing to protect.
export function canAccessRoute(session: Pick<PlatformSession, "permissions">, path: string): boolean {
  const rule = [...ROUTE_RULES]
    .sort((a, b) => b.path.length - a.path.length)
    .find(({ path: prefix }) => path === prefix || (prefix !== "/" && path.startsWith(`${prefix}/`)));

  return rule === undefined || can(session, rule.requires);
}
