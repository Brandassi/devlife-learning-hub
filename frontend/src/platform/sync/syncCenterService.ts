import type { StorageErrorCode } from "../../persistence/errors";
import { localProvider, remoteProvider } from "../../persistence/providers";
import { snapshotSignature } from "../../persistence/signature";
import { countRecords, diffSnapshots } from "../../persistence/snapshotDiff";
import { flushStores } from "../../persistence/syncService";
import type { SyncStatus } from "../../persistence/syncService";
import { can } from "../identity/permissions";
import type { Permission } from "../identity/permissions";
import { getPlatformSession } from "../identity/session";
import { evaluateSyncHealth } from "./syncHealth";
import type { ConnectionState, SyncHealth } from "./syncHealth";

// What the Sync Center knows beyond the engine's own status: whether the bridge
// and the database answer, how many records wait to be written, and whether the
// two copies agree. It only reads: a probe asks the bridge for its health and
// its data and compares them with the browser's, and changes nothing on either
// side. The engine (persistence/syncService) stays the only thing that writes.

export interface SyncProbe {
  at: number;
  bridge: ConnectionState;
  database: ConnectionState;
  errorCode: StorageErrorCode | null;
  // Records the browser has that MySQL lacks or holds differently; null when
  // MySQL could not be read.
  pendingRecords: number | null;
  signatureMismatch: boolean | null;
  localRecords: number;
  remoteRecords: number | null;
}

function unread(
  bridge: ConnectionState,
  database: ConnectionState,
  errorCode: StorageErrorCode | null,
  localRecords: number,
): SyncProbe {
  return {
    at: Date.now(),
    bridge,
    database,
    errorCode,
    pendingRecords: null,
    signatureMismatch: null,
    localRecords,
    remoteRecords: null,
  };
}

export async function probeSync(): Promise<SyncProbe> {
  flushStores();

  const localSnapshot = await localProvider.loadSnapshot();
  const localRecords = countRecords(localSnapshot);

  if (remoteProvider === null) {
    return { ...unread("disabled", "disabled", null, localRecords), pendingRecords: 0 };
  }

  const health = await remoteProvider.health();

  if (health.status === "disabled") {
    return unread("online", "disabled", "STORAGE_DISABLED", localRecords);
  }

  if (health.status === "error") {
    const code = health.error?.code ?? "INTERNAL";

    // The bridge itself did not answer: what is behind it cannot be told.
    return code === "SERVER_UNREACHABLE"
      ? unread("offline", "unknown", code, localRecords)
      : unread("online", "offline", code, localRecords);
  }

  try {
    const remoteSnapshot = await remoteProvider.loadSnapshot();

    // Pending is what the browser holds and MySQL lacks; what only MySQL holds
    // is not a pending write (the signature check reports the difference).
    const gap = diffSnapshots(localSnapshot, remoteSnapshot);

    return {
      at: Date.now(),
      bridge: "online",
      database: "online",
      errorCode: null,
      pendingRecords: gap.added + gap.changed,
      signatureMismatch: snapshotSignature(localSnapshot) !== snapshotSignature(remoteSnapshot),
      localRecords,
      remoteRecords: countRecords(remoteSnapshot),
    };
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? ((error as { code: StorageErrorCode }).code ?? "INTERNAL") : "INTERNAL";

    return code === "SERVER_UNREACHABLE"
      ? unread("offline", "unknown", code, localRecords)
      : unread("online", "offline", code, localRecords);
  }
}

export function healthOf(probe: SyncProbe | null, status: SyncStatus, nowMs: number): SyncHealth {
  return evaluateSyncHealth({
    mode: status.mode,
    state: status.state,
    nowMs,
    lastSyncedAt: status.lastSyncedAt,
    bridge: probe?.bridge ?? "unknown",
    database: probe?.database ?? "unknown",
    pendingRecords: probe?.pendingRecords ?? null,
    signatureMismatch: probe?.signatureMismatch ?? null,
  });
}

// The manual operations the Sync Center offers, and the permission each needs.
export type ManualAction = "sync" | "push" | "pull";

// All three are a person acting on purpose, which is for administrators; the
// automatic sync is the system's own (system:auto-sync) and is not one of these.
const ACTION_PERMISSION: Record<ManualAction, Permission> = {
  sync: "admin:manual-sync",
  push: "admin:manual-sync",
  pull: "admin:manual-sync",
};

// Whether the current session may run an action: the permissions the server
// granted it decide, and the server refuses the request anyway when they do not.
export function mayRun(action: ManualAction): boolean {
  return can(getPlatformSession(), ACTION_PERMISSION[action]);
}
