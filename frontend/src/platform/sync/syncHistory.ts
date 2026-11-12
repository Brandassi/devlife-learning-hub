import type { StorageMode } from "../../persistence/config";
import type {
  SyncEvent,
  SyncOperation,
  SyncOutcome,
  SyncTrigger,
} from "../../persistence/syncService";
import type { DeviceId, SessionId, UserId } from "../identity/identity";

// The synchronization history: a record of every operation that moved data, or
// failed to. Each entry says who did it (the user, when there is one), where (the
// device) and under which session, so the same trail is already an audit trail
// for Sprint 22, when several devices write to the same database.
//
// It lives under its own key on this browser, apart from the learner's data:
// it is never backed up, restored or synchronised, and it keeps the latest
// entries only.

export interface SyncAuditEntry {
  id: string;
  at: string;
  operation: SyncOperation;
  trigger: SyncTrigger;
  outcome: SyncOutcome;
  records: number;
  // The error code, when it failed.
  detail: string | null;
  // How a conflict was settled.
  resolution: "keep-local" | "keep-remote" | null;
  mode: StorageMode;
  // Who, where, under which session.
  userId: UserId;
  deviceId: DeviceId;
  sessionId: SessionId;
}

export const HISTORY_LIMIT = 100;

const STORAGE_KEY = "devlife.sync-history.v1";

export interface AuditContext {
  mode: StorageMode;
  userId: UserId;
  deviceId: DeviceId;
  sessionId: SessionId;
}

// An engine event, as a history entry.
export function toAuditEntry(event: SyncEvent, context: AuditContext, sequence: number): SyncAuditEntry {
  return {
    id: `${Date.parse(event.at)}-${sequence}`,
    at: event.at,
    operation: event.operation,
    trigger: event.trigger,
    outcome: event.outcome,
    records: event.records,
    detail: event.detail,
    resolution: event.resolution,
    ...context,
  };
}

// Newest last, bounded: the oldest go first.
export function appendEntry(
  entries: readonly SyncAuditEntry[],
  entry: SyncAuditEntry,
  limit: number = HISTORY_LIMIT,
): SyncAuditEntry[] {
  return [...entries, entry].slice(-limit);
}

const OPERATIONS: readonly string[] = ["push", "pull", "sync"];
const OUTCOMES: readonly string[] = ["success", "failed", "conflict"];

function isEntry(value: unknown): value is SyncAuditEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const entry = value as Partial<SyncAuditEntry>;

  return (
    typeof entry.id === "string" &&
    typeof entry.at === "string" &&
    typeof entry.records === "number" &&
    OPERATIONS.includes(entry.operation ?? "") &&
    OUTCOMES.includes(entry.outcome ?? "") &&
    typeof entry.deviceId === "string"
  );
}

const listeners = new Set<() => void>();
let entries: SyncAuditEntry[] | null = null;
let sequence = 0;

function read(): SyncAuditEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: { version?: number; entries?: unknown } | null = raw === null ? null : JSON.parse(raw);

    if (stored?.version === 1 && Array.isArray(stored.entries)) {
      return stored.entries.filter(isEntry).slice(-HISTORY_LIMIT);
    }
  } catch {
    // Unavailable storage or corrupted JSON: the history starts again.
  }

  return [];
}

// Newest last; keeps its identity until an entry is added, so it works as a
// store snapshot.
export function getSyncHistory(): readonly SyncAuditEntry[] {
  entries ??= read();

  return entries;
}

export function subscribeToSyncHistory(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function recordSyncEvent(event: SyncEvent, context: AuditContext): void {
  sequence += 1;
  entries = appendEntry(getSyncHistory(), toAuditEntry(event, context, sequence));

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, entries }));
  } catch {
    // Quota or privacy mode: the history still holds while the page is open.
  }

  listeners.forEach((listener) => listener());
}
