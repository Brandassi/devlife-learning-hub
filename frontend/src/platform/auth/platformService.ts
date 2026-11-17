import { api } from "./authClient";

// What the server reports about the platform, for administrators.

export interface StudentProgressSummary {
  userId: string;
  completedLessons: number;
  inProgressLessons: number;
}

export interface PlatformSummary {
  users: { total: number; students: number; administrators: number; moderators?: number; active: number; disabled: number };
  activeSessions: number;
  activeDevices: number;
  learning?: { completedLessons: number; inProgressLessons: number };
  studentsProgress?: StudentProgressSummary[];
}

export interface PlatformAnalytics {
  // Rows in each of the learner's tables.
  rows: Record<string, number>;
  completedConcepts: number;
  timelineByDay: { day: string; type: "lesson_started" | "lesson_completed"; total: number }[];
}

// A browser that signed in, as the server saw it.
export interface ServerDevice {
  sessionId: string;
  deviceId: string | null;
  userId: string;
  username: string;
  role: "ADMIN" | "MANAGER" | "MODERATOR" | "STUDENT";
  userAgent: string | null;
  startedAt: string;
  lastSeenAt: string;
  open: boolean;
  active: boolean;
}

export interface RoleMatrix {
  permissions: string[];
  roles: Record<"ADMIN" | "MANAGER" | "MODERATOR" | "STUDENT", string[]>;
}

export const getPlatformSummary = () => api<PlatformSummary>("platform/summary");
export const getPlatformAnalytics = () => api<PlatformAnalytics>("platform/analytics");
export const getServerDevices = async () => (await api<{ devices: ServerDevice[] }>("platform/devices")).devices;
export const getRoleMatrix = () => api<RoleMatrix>("platform/roles");

export type RuntimeStatus = "UP" | "DOWN" | "DISABLED" | "UNKNOWN";

// GET /api/platform/health (administrators): the watchdog's view of the platform.
export interface PlatformHealth {
  bridge: RuntimeStatus;
  database: RuntimeStatus;
  authentication: RuntimeStatus;
  sync: RuntimeStatus;
  deviceRegistry: RuntimeStatus;
  platformServices: RuntimeStatus;
  devices: number;
  activeDevices: number;
  users: number;
  activeSessions: number;
  // Statistics of ownership: users that own learning data, devices with an owner, sessions of a user.
  ownedUsers: number;
  ownedDevices: number;
  ownedSessions: number;
  timestamp: string;
  components: Record<string, { status: RuntimeStatus; since: string; failures: number; recoveries: number; detail?: string }>;
  runtime: {
    startedAt: string;
    uptimeSeconds: number;
    checks: number;
    failures: number;
    recoveries: number;
    retries: number;
    reconnections: number;
  };
  pool?: { state: string; active: number; idle: number; total: number; waiting: number; maximum: number };
}

export const getPlatformHealth = () => api<PlatformHealth>("platform/health");

// Who owns what (administrators): counts and metadata, never anybody's learning data.
interface OwnershipUser {
  userId: string;
  username: string;
  name: string;
  role: "ADMIN" | "MODERATOR" | "STUDENT";
  status: "ACTIVE" | "DISABLED";
  bootstrap: boolean;
  devices: number;
  sessions: number;
  // How many learning records the user owns, in total.
  records: number;
  lastSyncAt: string | null;
}

interface OwnedDevice {
  deviceId: string;
  ownerUserId: string;
  ownerUsername: string;
  name: string;
  userAgent: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  revoked: boolean;
  openSessions: number;
}

interface SyncEventRecord {
  userId: string;
  username: string;
  deviceId: string | null;
  sessionId: string | null;
  operation: "push" | "pull";
  section: string;
  status: "success" | "failed";
  records: number;
  detail: string | null;
  at: string;
}

export interface Ownership {
  totals: { ownedUsers: number; ownedDevices: number; ownedSessions: number };
  users: OwnershipUser[];
  devices: OwnedDevice[];
  recentSyncEvents: SyncEventRecord[];
}

export const getOwnership = () => api<Ownership>("platform/ownership");
