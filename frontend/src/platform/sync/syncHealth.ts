import type { StorageMode } from "../../persistence/config";
import type { SyncState } from "../../persistence/syncService";

// Is synchronization healthy? As pure rules over what was measured: the bridge,
// the database, the records waiting to be written, whether the two copies agree,
// and how long they have been waiting. The answer is one level the learner takes
// in at a glance, plus the checks and reasons behind it.

export type ConnectionState = "online" | "offline" | "unknown" | "disabled";
export type CheckLevel = "ok" | "warning" | "critical" | "unknown" | "off";
// healthy: nothing to do. attention: something is behind or unreachable, and
// the app keeps working. critical: the two copies disagree or an error needs
// the learner. disabled: synchronization is off (local mode). checking: nothing
// was measured yet, so nothing can be claimed.
export type HealthLevel = "healthy" | "attention" | "critical" | "disabled" | "checking";
export type HealthCheckId = "bridge" | "database" | "pending" | "signature" | "delay";
export type HealthReason =
  | "conflict"
  | "error"
  | "bridge-offline"
  | "database-offline"
  | "pending-writes"
  | "signature-mismatch"
  | "sync-delay";

// Records waiting longer than this are late; longer than the second, very late.
export const DELAY_WARNING_MS = 60_000;
export const DELAY_CRITICAL_MS = 15 * 60_000;

export interface HealthInput {
  mode: StorageMode;
  state: SyncState;
  nowMs: number;
  lastSyncedAt: string | null;
  bridge: ConnectionState;
  database: ConnectionState;
  // Records the browser has that MySQL does not (or holds differently); null
  // when MySQL could not be read.
  pendingRecords: number | null;
  // The two copies' fingerprints differ; null when MySQL could not be read.
  signatureMismatch: boolean | null;
}

export interface HealthCheck {
  id: HealthCheckId;
  level: CheckLevel;
  // The number the check is about: pending records, or the delay in ms.
  value: number | null;
}

export interface HealthReasonItem {
  code: HealthReason;
  level: "warning" | "critical";
}

export interface SyncHealth {
  level: HealthLevel;
  checks: HealthCheck[];
  reasons: HealthReasonItem[];
  // How long the pending records have waited; null when none do.
  delayMs: number | null;
}

function connectionLevel(connection: ConnectionState): CheckLevel {
  switch (connection) {
    case "online":
      return "ok";
    case "offline":
      return "warning";
    case "unknown":
      return "unknown";
    case "disabled":
      return "off";
  }
}

export function evaluateSyncHealth(input: HealthInput): SyncHealth {
  const { state, nowMs } = input;

  if (input.mode === "local") {
    const off: HealthCheck[] = (["bridge", "database", "pending", "signature", "delay"] as const).map(
      (id) => ({ id, level: "off", value: null }),
    );

    return { level: "disabled", checks: off, reasons: [], delayMs: null };
  }

  const pending = input.pendingRecords;
  const reachable = input.bridge === "online" && input.database === "online";
  const waiting = pending !== null && pending > 0;

  // How long what is waiting has waited: since the last sync (it was in step
  // then); never, if it never was.
  const delayMs =
    waiting && input.lastSyncedAt !== null ? Math.max(0, nowMs - Date.parse(input.lastSyncedAt)) : null;

  const pendingLevel: CheckLevel =
    pending === null ? "unknown" : !waiting ? "ok" : reachable ? "ok" : "warning";

  // Equal fingerprints: fine. Different while records are waiting, and the app
  // does not claim to be in step: that is the explanation, already reported by
  // the pending records, so it is not reported twice. Different while the app
  // says the copies are in step, or in conflict: something is wrong.
  const mismatch = input.signatureMismatch;
  const explained = waiting && state !== "synced" && state !== "conflict";
  const signatureLevel: CheckLevel =
    mismatch === null
      ? "unknown"
      : !mismatch || explained
        ? "ok"
        : state === "synced" || state === "conflict"
          ? "critical"
          : "warning";

  const delayLevel: CheckLevel = pending === null
    ? "unknown"
    : !waiting
      ? "ok"
      : delayMs === null
      ? "warning"
      : delayMs >= DELAY_CRITICAL_MS
        ? "critical"
        : delayMs >= DELAY_WARNING_MS
          ? "warning"
          : "ok";

  const checks: HealthCheck[] = [
    { id: "bridge", level: connectionLevel(input.bridge), value: null },
    {
      id: "database",
      level: input.database === "disabled" ? "warning" : connectionLevel(input.database),
      value: null,
    },
    { id: "pending", level: pendingLevel, value: pending },
    { id: "signature", level: signatureLevel, value: null },
    { id: "delay", level: delayLevel, value: delayMs },
  ];

  const reasons: HealthReasonItem[] = [];
  const add = (code: HealthReason, level: "warning" | "critical") => reasons.push({ code, level });
  const levelOf = (id: HealthCheckId) => checks.find((check) => check.id === id)?.level;

  if (state === "conflict") {
    add("conflict", "critical");
  }

  if (state === "error") {
    add("error", "critical");
  }

  if (levelOf("bridge") === "warning") {
    add("bridge-offline", "warning");
  }

  if (levelOf("database") === "warning") {
    add("database-offline", "warning");
  }

  // In a conflict the difference between the copies is the conflict itself:
  // its reason says it, so the rows below are not repeated as reasons.
  const conflicted = state === "conflict";

  if (!conflicted && (levelOf("signature") === "critical" || levelOf("signature") === "warning")) {
    add("signature-mismatch", levelOf("signature") === "critical" ? "critical" : "warning");
  }

  if (!conflicted && levelOf("pending") === "warning") {
    add("pending-writes", "warning");
  }

  if (!conflicted && (levelOf("delay") === "critical" || levelOf("delay") === "warning")) {
    add("sync-delay", levelOf("delay") === "critical" ? "critical" : "warning");
  }

  const unmeasured = checks.every((check) => check.level === "unknown" || check.level === "off");
  const level: HealthLevel = reasons.some((reason) => reason.level === "critical")
    ? "critical"
    : reasons.length > 0
      ? "attention"
      : unmeasured
        ? "checking"
        : "healthy";

  return { level, checks, reasons, delayMs };
}
