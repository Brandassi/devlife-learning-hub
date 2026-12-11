import { api } from "./authClient";

// What the platform reports about itself, for administrators: counted from the accounts and the learning records.

export interface StudentProgressSummary {
  userId: string;
  completedLessons: number;
  inProgressLessons: number;
}

export interface PlatformSummary {
  users: { total: number; students: number; administrators: number; managers?: number; moderators?: number; active: number; disabled: number };
  learning?: { completedLessons: number; inProgressLessons: number };
  studentsProgress?: StudentProgressSummary[];
}

export interface PlatformAnalytics {
  // How many records of each kind the learners own, all together.
  rows: Record<string, number>;
  completedConcepts: number;
  timelineByDay: { day: string; type: "lesson_started" | "lesson_completed"; total: number }[];
}

export interface RoleMatrix {
  permissions: string[];
  roles: Record<"ADMIN" | "MANAGER" | "MODERATOR" | "STUDENT", string[]>;
}

export const getPlatformSummary = () => api<PlatformSummary>("platform/summary");
export const getPlatformAnalytics = () => api<PlatformAnalytics>("platform/analytics");
export const getRoleMatrix = () => api<RoleMatrix>("platform/roles");
