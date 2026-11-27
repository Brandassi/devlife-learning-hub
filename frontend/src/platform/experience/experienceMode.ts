import type { PlatformSession, UserRole } from "../identity/identity";
import { LOGIN_PATH } from "../identity/identity";
import { canAccessRoute } from "../identity/permissions";

// The experience a person gets once they are in. There is one app and one login;
// the role decides what the app shows:
//
//   ADMIN      the Learning OS + the Platform Control Center
//   MANAGER    the executive view (/manager) only
//   STUDENT    the Learning OS only
//   MODERATOR  the Learning OS only (it has no administrative power in the browser)
//
// The role is one per user, and an administrator already has every student
// feature, so a mode is the role itself and not a combination of anything.

export const EXPERIENCE_MODES = ["ADMIN", "MANAGER", "MODERATOR", "STUDENT"] as const;
export type ExperienceMode = (typeof EXPERIENCE_MODES)[number];

export function experienceModeFor(role?: UserRole): ExperienceMode {
  switch (role) {
    case "ADMIN":
      return "ADMIN";
    case "MANAGER":
      return "MANAGER";
    case "MODERATOR":
      return "MODERATOR";
    default:
      return "STUDENT";
  }
}

const STARTING_POINTS: Record<ExperienceMode, string> = {
  ADMIN: "/platform",
  MANAGER: "/manager",
  MODERATOR: "/",
  STUDENT: "/",
};

export function startingPointFor(mode: ExperienceMode): string {
  return STARTING_POINTS[mode];
}

// After signing in: the page the person was trying to reach, when it is one of
// this app's own and their role allows it; otherwise the mode's starting point.
export function destinationAfterSignIn(session: Pick<PlatformSession, "role" | "permissions">, next: string | null): string {
  const internal = next !== null && next.startsWith("/") && !next.startsWith("//") && !next.startsWith(LOGIN_PATH);

  if (internal && next !== "/" && canAccessRoute(session, next.split(/[?#]/)[0])) {
    return next;
  }

  return startingPointFor(experienceModeFor(session.role));
}
