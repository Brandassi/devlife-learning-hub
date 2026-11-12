import { getExerciseById } from "../services/exerciseService";
import { persistenceConfig } from "./config";
import { asManualSync } from "./requestAuth";
import { StorageError, isUnavailable, toStorageError } from "./errors";
import type { StorageErrorCode } from "./errors";
import { HybridStorageProvider } from "./HybridStorageProvider";
import { localProvider as local, remoteProvider as remote } from "./providers";
import { snapshotSignature } from "./signature";
import { countRecords, diffSnapshots } from "./snapshotDiff";
import { emptySnapshot } from "./snapshot";
import { summarizeBackup } from "./backupValidation";
import type { BackupFile, BackupSummary, MasterySection, PracticeSection } from "./schema";
import { describeStorageError } from "./storageMessages";
import type { StorageHealth } from "./StorageProvider";

// Keeps the browser's storage and MySQL in step, in the mysql and hybrid modes.
//
// The stores of the app (progress, practice, review, XP, notes) are
// synchronous and keep their working copy in the browser, so the browser's
// storage is always the copy the app runs on. This module is what makes MySQL
// follow it, and what loads MySQL's data into the browser at startup:
//
//   startup   MySQL is read before the app starts (startPersistence).
//   running   a change in the browser is pushed to MySQL a few seconds later.
//
// Nothing is ever overwritten blindly. Each side's fingerprint is compared with
// the one it had at the last sync: only one side changed -> the other follows;
// both changed -> a conflict, left for the learner to resolve.
//
// This file must not import the stores: it runs before they are loaded (they
// read the browser's storage when they are first imported).

export type SyncState =
  | "local" // the mode is local: nothing to sync
  | "connecting"
  | "synced"
  | "syncing"
  | "pending" // the browser has changes MySQL does not have yet
  | "offline" // MySQL cannot be reached: the app runs on the browser's copy
  | "conflict"
  | "error";

export interface SyncStatus {
  mode: typeof persistenceConfig.mode;
  state: SyncState;
  lastSyncedAt: string | null;
  error: { code: StorageErrorCode; title: string; hint: string; detail?: string } | null;
  conflict: { local: BackupSummary; remote: BackupSummary } | null;
}

// Audit trail ------------------------------------------------------------------------
//
// Every operation that moves data, or fails to, is announced here, so a history
// of synchronization can be kept next to the engine without the engine knowing
// about it. A listener failing never affects a sync.

export type SyncOperation = "push" | "pull" | "sync";
// Who started it: the app starting, the periodic check, the learner, the
// settling of a conflict, or a restore.
export type SyncTrigger = "startup" | "auto" | "manual" | "conflict" | "restore";
export type SyncOutcome = "success" | "failed" | "conflict";

export interface SyncEvent {
  at: string;
  // "sync" is an attempt that failed before it was known which way it went.
  operation: SyncOperation;
  trigger: SyncTrigger;
  outcome: SyncOutcome;
  // Records moved; for a conflict, the records that differ.
  records: number;
  // The error code, when it failed.
  detail: string | null;
  // How a conflict was settled.
  resolution: "keep-local" | "keep-remote" | null;
}

const eventListeners = new Set<(event: SyncEvent) => void>();

export function subscribeToSyncEvents(listener: (event: SyncEvent) => void): () => void {
  eventListeners.add(listener);

  return () => eventListeners.delete(listener);
}

function emit(event: Omit<SyncEvent, "at" | "detail" | "resolution"> & Partial<SyncEvent>): void {
  const full: SyncEvent = { at: new Date().toISOString(), detail: null, resolution: null, ...event };

  for (const listener of eventListeners) {
    try {
      listener(full);
    } catch {
      // The history is not worth a failed sync.
    }
  }
}

// The operation in flight, so a failure can say what was being done.
let inFlight: { operation: SyncOperation; records: number } | null = null;

// What each side looked like at the last sync. They are kept apart because the
// database may store the same data in a slightly different form.
interface SyncMeta {
  version: 1;
  localSignature: string | null;
  remoteSignature: string | null;
  lastSyncedAt: string | null;
}

const META_KEY = "devlife.sync.v1";
const CHECK_INTERVAL_MS = 4_000;
const MAX_BACKOFF_MS = 60_000;
const BOOT_TIMEOUT_MS = 6_000;

const mode = persistenceConfig.mode;

let status: SyncStatus = {
  mode,
  state: mode === "local" ? "local" : "connecting",
  lastSyncedAt: null,
  error: null,
  conflict: null,
};
const listeners = new Set<() => void>();
let busy = false;
let timer: number | null = null;
let failures = 0;
let nextAttemptAt = 0;
let lastLocalSignature: string | null = null;
let pendingConflict: { local: BackupFile | null; remote: BackupFile | null } | null = null;

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeToSync(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  listeners.forEach((listener) => listener());
}

function fail(error: unknown): StorageError {
  const failure = toStorageError(error);
  const message = describeStorageError(failure.code);

  setStatus({
    state: isUnavailable(failure.code) ? "offline" : "error",
    error: {
      code: failure.code,
      title: message.title,
      hint: message.hint,
      detail: failure.detail ?? failure.message,
    },
  });

  return failure;
}

// Meta ------------------------------------------------------------------------------

function readMeta(): SyncMeta {
  try {
    const raw = window.localStorage.getItem(META_KEY);
    const meta: Partial<SyncMeta> | null = raw === null ? null : JSON.parse(raw);

    if (meta?.version === 1) {
      return {
        version: 1,
        localSignature: typeof meta.localSignature === "string" ? meta.localSignature : null,
        remoteSignature: typeof meta.remoteSignature === "string" ? meta.remoteSignature : null,
        lastSyncedAt: typeof meta.lastSyncedAt === "string" ? meta.lastSyncedAt : null,
      };
    }
  } catch {
    // No usable record: nothing has been synced yet.
  }

  return { version: 1, localSignature: null, remoteSignature: null, lastSyncedAt: null };
}

function writeMeta(localSignature: string, remoteSignature: string): void {
  const meta: SyncMeta = {
    version: 1,
    localSignature,
    remoteSignature,
    lastSyncedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Without the record the next start compares both sides again: safe.
  }

  lastLocalSignature = localSignature;
  setStatus({ lastSyncedAt: meta.lastSyncedAt });
}

// Data -------------------------------------------------------------------------------

// The stores write after a delay and flush when the page is hidden: the same
// signal makes them write now, so what is read next is what the learner has.
export function flushStores(): void {
  window.dispatchEvent(new Event("pagehide"));
}

// The database copy files each exercise result under its concept.
export function withConceptIds<T extends { practice: PracticeSection }>(snapshot: T): T {
  const results = Object.fromEntries(
    Object.entries(snapshot.practice.results).map(([id, result]) => {
      const conceptId = getExerciseById(id)?.conceptId;

      return [id, conceptId === undefined ? result : { ...result, conceptId }];
    }),
  );

  return { ...snapshot, practice: { results } };
}

async function readLocal(): Promise<BackupFile | null> {
  return local.loadSnapshot();
}

// Mastery is derived from the stores, which this file cannot import (see the
// top): the app registers how to compute it once the stores are loaded. Until
// then a push leaves the mastery MySQL has as it is.
let masterySource: (() => MasterySection) | null = null;

export function registerMasterySource(source: () => MasterySection): void {
  masterySource = source;
}

// Sends the browser's data to MySQL and notes what both sides look like now.
async function push(snapshot: BackupFile | null, mastery?: MasterySection): Promise<void> {
  if (remote === null) {
    throw new StorageError("STORAGE_DISABLED", "O modo de armazenamento é local");
  }

  const { mastery: _local, ...sections } = withConceptIds(snapshot ?? emptySnapshot());
  const derived = mastery ?? masterySource?.();

  void _local;

  await remote.saveSnapshot(derived ? { ...sections, mastery: derived } : sections);
  writeMeta(snapshotSignature(snapshot), snapshotSignature(await remote.loadSnapshot()));
}

// Loads MySQL's data into the browser and notes what both sides look like now.
async function pull(snapshot: BackupFile | null): Promise<void> {
  await local.saveSnapshot(snapshot ?? emptySnapshot());
  writeMeta(snapshotSignature(await readLocal()), snapshotSignature(snapshot));
}

type Reconciled = "synced" | "pushed" | "pulled" | "conflict";

// Compares both sides with what they were at the last sync and brings the one
// that is behind up to date. allowPull = false is for when the app is already
// running on the browser's copy: loading MySQL's data then needs a reload, so
// it is left to an explicit action.
async function reconcile(allowPull: boolean, trigger: SyncTrigger): Promise<Reconciled> {
  if (remote === null) {
    return "synced";
  }

  flushStores();

  const [localSnapshot, remoteSnapshot] = await Promise.all([readLocal(), remote.loadSnapshot()]);
  const localSignature = snapshotSignature(localSnapshot);
  const remoteSignature = snapshotSignature(remoteSnapshot);
  const meta = readMeta();

  if (localSignature === remoteSignature) {
    writeMeta(localSignature, remoteSignature);

    return "synced";
  }

  // Never synced: whichever side has data counts as changed.
  const neverSynced = meta.localSignature === null || meta.remoteSignature === null;
  const localChanged = neverSynced ? localSnapshot !== null : localSignature !== meta.localSignature;
  const remoteChanged = neverSynced
    ? remoteSnapshot !== null
    : remoteSignature !== meta.remoteSignature;

  if (localChanged && remoteChanged) {
    pendingConflict = { local: localSnapshot, remote: remoteSnapshot };
    emit({
      operation: "sync",
      trigger,
      outcome: "conflict",
      records: diffSnapshots(localSnapshot, remoteSnapshot).total,
    });
    setStatus({
      state: "conflict",
      error: null,
      conflict: {
        local: summarizeBackup(localSnapshot ?? emptySnapshot()),
        remote: summarizeBackup(remoteSnapshot ?? emptySnapshot()),
      },
    });

    return "conflict";
  }

  if (remoteChanged) {
    if (!allowPull || remoteSnapshot === null) {
      return "synced";
    }

    const records = diffSnapshots(remoteSnapshot, localSnapshot).total;

    inFlight = { operation: "pull", records };
    await pull(remoteSnapshot);
    inFlight = null;
    emit({ operation: "pull", trigger, outcome: "success", records });

    return "pulled";
  }

  const records = diffSnapshots(localSnapshot, remoteSnapshot).total;

  inFlight = { operation: "push", records };
  await push(localSnapshot);
  inFlight = null;
  emit({ operation: "push", trigger, outcome: "success", records });

  return "pushed";
}

// Runs a reconcile and turns its outcome (or failure) into the status.
async function run(allowPull: boolean, trigger: SyncTrigger): Promise<Reconciled | "failed"> {
  if (remote === null || busy) {
    return "failed";
  }

  busy = true;
  setStatus({ state: "syncing" });

  try {
    const outcome = await reconcile(allowPull, trigger);

    failures = 0;

    if (outcome !== "conflict") {
      pendingConflict = null;
      setStatus({ state: "synced", error: null, conflict: null });
    }

    return outcome;
  } catch (error) {
    const failure = fail(error);

    emit({
      operation: inFlight?.operation ?? "sync",
      trigger,
      outcome: "failed",
      records: inFlight?.records ?? 0,
      detail: failure.code,
    });
    inFlight = null;
    failures += 1;
    nextAttemptAt = Date.now() + Math.min(MAX_BACKOFF_MS, CHECK_INTERVAL_MS * 2 ** failures);

    return "failed";
  } finally {
    busy = false;
  }
}

async function tick(): Promise<void> {
  if (remote === null || busy || status.state === "conflict" || Date.now() < nextAttemptAt) {
    return;
  }

  flushStores();

  const signature = snapshotSignature(await readLocal());

  if (signature === lastLocalSignature) {
    return;
  }

  setStatus({ state: "pending" });
  await run(false, "auto");
}

// Public API ---------------------------------------------------------------------------

// Called before the app is loaded: in the mysql and hybrid modes, MySQL's data
// goes into the browser first, so the stores start from it. It never throws and
// never waits long: with MySQL down the app starts on the browser's copy.
export async function startPersistence(): Promise<void> {
  if (remote === null) {
    return;
  }

  if (persistenceConfig.warning) {
    console.warn(persistenceConfig.warning);
  }

  lastLocalSignature = readMeta().localSignature;

  const outcome = await Promise.race([
    run(true, "startup"),
    new Promise<"failed">((resolve) => window.setTimeout(() => resolve("failed"), BOOT_TIMEOUT_MS)),
  ]);

  if (outcome === "failed" && status.state === "syncing") {
    setStatus({ state: "offline" });
  }

  timer ??= window.setInterval(() => void tick(), CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void tick();
    }
  });
}

// Pushes or pulls now. After a pull the page reloads, so the stores read what
// was just loaded.
async function syncNowWork(): Promise<Reconciled | "failed"> {
  nextAttemptAt = 0;

  const outcome = await run(true, "manual");

  if (outcome === "pulled") {
    window.location.reload();
  }

  return outcome;
}

export async function testConnection(): Promise<StorageHealth> {
  if (remote === null) {
    return { status: "disabled", provider: "local" };
  }

  const health = await remote.health();

  if (health.status === "error" && health.error) {
    const message = describeStorageError(health.error.code);

    setStatus({
      state: isUnavailable(health.error.code) ? "offline" : "error",
      error: {
        code: health.error.code,
        title: message.title,
        hint: message.hint,
        detail: health.error.message,
      },
    });
  } else if (health.status === "ok" && status.state !== "conflict") {
    setStatus({ error: null, state: status.state === "synced" ? "synced" : "pending" });
    nextAttemptAt = 0;
  }

  return health;
}

// Settles a conflict: the browser's data replaces MySQL's, or MySQL's replaces
// the browser's (and the page reloads).
async function resolveConflictWork(keep: "local" | "remote"): Promise<void> {
  if (remote === null || pendingConflict === null) {
    return;
  }

  const { local: localSnapshot, remote: remoteSnapshot } = pendingConflict;

  const resolution = keep === "local" ? "keep-local" : "keep-remote";
  const records =
    keep === "local"
      ? diffSnapshots(localSnapshot, remoteSnapshot).total
      : diffSnapshots(remoteSnapshot, localSnapshot).total;

  try {
    if (keep === "local") {
      await push(localSnapshot);
    } else {
      await pull(remoteSnapshot);
    }
  } catch (error) {
    const failure = fail(error);

    emit({
      operation: keep === "local" ? "push" : "pull",
      trigger: "conflict",
      outcome: "failed",
      records,
      detail: failure.code,
      resolution,
    });

    return;
  }

  emit({
    operation: keep === "local" ? "push" : "pull",
    trigger: "conflict",
    outcome: "success",
    records,
    resolution,
  });
  pendingConflict = null;
  setStatus({ state: "synced", error: null, conflict: null });

  if (keep === "remote") {
    window.location.reload();
  }
}

// What a restore calls after it wrote the browser's data: MySQL gets the same
// data right away. In hybrid mode that is the hybrid provider's job (browser
// and MySQL together, MySQL's failure tolerated); in mysql mode MySQL is
// written directly. Either way a failure does not undo the restore: MySQL stays
// behind, the app says so, and the next sync catches up.
async function pushAfterRestoreWork(restored: BackupFile): Promise<StorageError | null> {
  if (remote === null) {
    return null;
  }

  let tolerated: StorageError | null = null;

  try {
    if (mode === "hybrid") {
      await new HybridStorageProvider(local, remote, (error) => {
        tolerated = error;
      }).saveSnapshot(withConceptIds(restored));

      if (tolerated !== null) {
        throw tolerated;
      }

      writeMeta(snapshotSignature(await readLocal()), snapshotSignature(await remote.loadSnapshot()));
    } else {
      await push(await readLocal(), restored.mastery);
    }

    pendingConflict = null;
    setStatus({ state: "synced", error: null, conflict: null });
    emit({ operation: "push", trigger: "restore", outcome: "success", records: countRecords(restored) });

    return null;
  } catch (error) {
    nextAttemptAt = 0;
    setStatus({ conflict: null });

    const failure = fail(error);

    emit({
      operation: "push",
      trigger: "restore",
      outcome: "failed",
      records: countRecords(restored),
      detail: failure.code,
    });

    return failure;
  }
}

// Manual operations ----------------------------------------------------------------------
//
// Explicit, one-way, and only ever started by the learner after a confirmation:
// "send what the browser has to MySQL", or "bring what MySQL has to the browser".
// Neither runs by itself, and neither runs when it would replace data with nothing.

export interface ManualSyncPreview {
  local: BackupSummary;
  remote: BackupSummary;
  // Records a push would write to MySQL, and a pull would write to the browser.
  toRemote: number;
  toLocal: number;
  localEmpty: boolean;
  remoteEmpty: boolean;
}

// What a manual push or pull would do, without doing anything. Null in local mode.
export async function previewManualSync(): Promise<ManualSyncPreview | null> {
  if (remote === null) {
    return null;
  }

  flushStores();

  const [localSnapshot, remoteSnapshot] = await Promise.all([readLocal(), remote.loadSnapshot()]);

  return {
    local: summarizeBackup(localSnapshot ?? emptySnapshot()),
    remote: summarizeBackup(remoteSnapshot ?? emptySnapshot()),
    toRemote: diffSnapshots(localSnapshot, remoteSnapshot).total,
    toLocal: diffSnapshots(remoteSnapshot, localSnapshot).total,
    localEmpty: localSnapshot === null,
    remoteEmpty: remoteSnapshot === null,
  };
}

// Replaces MySQL's data with the browser's. Refused when the browser has none.
async function pushLocalToRemoteWork(): Promise<"pushed" | "refused" | "failed"> {
  if (remote === null || busy) {
    return "refused";
  }

  const before = status.state;

  busy = true;
  setStatus({ state: "syncing" });

  try {
    flushStores();

    const [localSnapshot, remoteSnapshot] = await Promise.all([readLocal(), remote.loadSnapshot()]);

    if (localSnapshot === null) {
      setStatus({ state: before });

      return "refused";
    }

    const records = diffSnapshots(localSnapshot, remoteSnapshot).total;

    inFlight = { operation: "push", records };
    await push(localSnapshot);
    inFlight = null;
    pendingConflict = null;
    failures = 0;
    setStatus({ state: "synced", error: null, conflict: null });
    emit({ operation: "push", trigger: "manual", outcome: "success", records });

    return "pushed";
  } catch (error) {
    const failure = fail(error);

    emit({
      operation: inFlight?.operation ?? "push",
      trigger: "manual",
      outcome: "failed",
      records: inFlight?.records ?? 0,
      detail: failure.code,
    });
    inFlight = null;

    return "failed";
  } finally {
    busy = false;
  }
}

// Replaces the browser's data with MySQL's, then reloads so the stores read it.
// Refused when MySQL has none.
async function pullRemoteToLocalWork(): Promise<"pulled" | "refused" | "failed"> {
  if (remote === null || busy) {
    return "refused";
  }

  const before = status.state;

  busy = true;
  setStatus({ state: "syncing" });

  try {
    const remoteSnapshot = await remote.loadSnapshot();

    if (remoteSnapshot === null) {
      setStatus({ state: before });

      return "refused";
    }

    flushStores();

    const records = diffSnapshots(remoteSnapshot, await readLocal()).total;

    inFlight = { operation: "pull", records };
    await pull(remoteSnapshot);
    inFlight = null;
    pendingConflict = null;
    failures = 0;
    setStatus({ state: "synced", error: null, conflict: null });
    emit({ operation: "pull", trigger: "manual", outcome: "success", records });
    window.location.reload();

    return "pulled";
  } catch (error) {
    const failure = fail(error);

    emit({
      operation: inFlight?.operation ?? "pull",
      trigger: "manual",
      outcome: "failed",
      records: inFlight?.records ?? 0,
      detail: failure.code,
    });
    inFlight = null;

    return "failed";
  } finally {
    busy = false;
  }
}

// What a person does on purpose is marked as such to the server, which only lets
// administrators do it (the automatic sync is the system's own and needs no mark).
export function syncNow(): Promise<Reconciled | "failed"> {
  return asManualSync(() => syncNowWork());
}

export function resolveConflict(keep: "local" | "remote"): Promise<void> {
  return asManualSync(() => resolveConflictWork(keep));
}

export function pushAfterRestore(restored: BackupFile): Promise<StorageError | null> {
  return asManualSync(() => pushAfterRestoreWork(restored));
}

export function pushLocalToRemote(): Promise<"pushed" | "refused" | "failed"> {
  return asManualSync(() => pushLocalToRemoteWork());
}

export function pullRemoteToLocal(): Promise<"pulled" | "refused" | "failed"> {
  return asManualSync(() => pullRemoteToLocalWork());
}

