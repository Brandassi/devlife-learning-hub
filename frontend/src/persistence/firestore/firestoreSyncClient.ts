import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit as limitTo,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
} from "firebase/firestore";
import type { DocumentData, Firestore, Transaction } from "firebase/firestore";
import { getCurrentDevice, getCurrentDeviceId } from "../../platform/device/deviceStore";
import { getFirebase } from "../../platform/firebase/firebaseApp";
import { StorageError } from "../errors";
import type {
  ChangesPage,
  ConflictRecord,
  HeartbeatResponse,
  HistoryEntry,
  OperationResult,
  PushResponse,
  ResolveChoice,
  ResolveResponse,
  SnapshotResponse,
  SyncChange,
  SyncDiagnosticsResponse,
  SyncOperation,
} from "../syncClient";
import { REPLACE, UNKNOWN_BASE, decide, same } from "./mergeRules";
import type { Decision } from "./mergeRules";

// Sync model v3 on Cloud Firestore: the same records, versions, feed, operation ids and conflict rules as the Java
// bridge (see docs/sync.md), kept under the signed-in user's own document so that the rules (firestore.rules) can say
// "this is yours and nobody else's". There is no server of ours in between (the Spark plan has no Cloud Functions), so
// a push is a Firestore *transaction* run by the browser: it reads the cursor and the records it touches, decides with
// the pure merge rules, and writes records, feed entries, operation outcomes and conflicts together or not at all.
//
//   users/{uid}/sync/cursor          { headSeq, minSeq, epoch, nextConflictId, openConflicts }
//   users/{uid}/records/{id}         { section, key, version, deleted, valueJson, deviceId, openConflictId, updatedAt }
//   users/{uid}/changes/{seq}        the feed: { seq, section, key, kind, version, deviceId, valueJson, createdAt }
//   users/{uid}/ops/{opId}           the outcome of every operation ever applied (idempotency)
//   users/{uid}/conflicts/{id}       note conflicts waiting for a person, and the ones settled by a rule
//   users/{uid}/devices/{deviceId}   what each device last said about itself (heartbeat)
//   users/{uid}/history/{auto}       the timeline the Sync Center shows
//
// Values travel as JSON text (valueJson): Firestore refuses arrays inside arrays and the records are free-form.

const MAX_OPERATIONS = 500;
const MAX_PAGE = 500;
// Each operation writes up to four documents and a Firestore transaction takes at most 500 writes.
const CHUNK = 40;
const KEY = /^[A-Za-z0-9@._:-]{1,160}$/;
const SECTIONS = new Set(["progress", "timeline", "reviews", "practice", "notes", "mastery"]);
// A device doc is rewritten at most this often when nothing about it changed (Spark: 20 000 writes a day).
const DEVICE_WRITE_EVERY_MS = 5 * 60_000;

interface Cursor {
  headSeq: number;
  minSeq: number;
  epoch: number;
  nextConflictId: number;
  openConflicts: number;
}

interface StoredRecord {
  section: string;
  key: string;
  version: number;
  deleted: boolean;
  valueJson: string | null;
  deviceId: string | null;
  openConflictId: number | null;
  updatedAt: string;
}

const EMPTY_CURSOR: Cursor = { headSeq: 0, minSeq: 0, epoch: 1, nextConflictId: 1, openConflicts: 0 };

const nowIso = (): string => new Date().toISOString();
const seqId = (seq: number): string => String(seq).padStart(12, "0");
export const recordDocId = (section: string, key: string): string => `${section}__${encodeURIComponent(key)}`;

function parse(text: unknown): unknown {
  if (typeof text !== "string") {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const stringify = (value: unknown): string | null => (value === null || value === undefined ? null : JSON.stringify(value));

// What a Firestore failure means to the sync service: the store is unreachable, or this account may not do that.
export function toSyncError(error: unknown): StorageError {
  if (error instanceof StorageError) {
    return error;
  }

  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : "";
  const detail = error instanceof Error ? error.message : String(error);

  if (code === "unavailable" || code === "deadline-exceeded" || code === "cancelled" || code === "failed-precondition" || code === "aborted") {
    return new StorageError("SERVER_UNREACHABLE", "O Firestore não respondeu", detail);
  }

  if (code === "unauthenticated") {
    return new StorageError("UNAUTHENTICATED", "Entre novamente para sincronizar", detail);
  }

  if (code === "permission-denied") {
    return new StorageError("FORBIDDEN", "Esta conta não pode gravar estes dados", detail);
  }

  if (code === "resource-exhausted") {
    return new StorageError("QUOTA_EXCEEDED", "A cota diária do Firestore (plano gratuito) acabou; a sincronização volta amanhã", detail);
  }

  if (code === "invalid-argument" || code === "out-of-range") {
    return new StorageError("INVALID_DATA", "O Firestore recusou os dados", detail);
  }

  return new StorageError("INTERNAL", "Erro inesperado no Firestore", detail);
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toSyncError(error);
  }
}

interface Scope {
  db: Firestore;
  uid: string;
  deviceId: string;
}

function scope(): Scope {
  const { db, auth } = getFirebase();
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new StorageError("UNAUTHENTICATED", "Ninguém entrou: não há conta para sincronizar");
  }

  return { db, uid, deviceId: getCurrentDeviceId() };
}

const refs = (s: Scope) => ({
  cursor: doc(s.db, "users", s.uid, "sync", "cursor"),
  record: (section: string, key: string) => doc(s.db, "users", s.uid, "records", recordDocId(section, key)),
  records: collection(s.db, "users", s.uid, "records"),
  change: (seq: number) => doc(s.db, "users", s.uid, "changes", seqId(seq)),
  changes: collection(s.db, "users", s.uid, "changes"),
  op: (opId: string) => doc(s.db, "users", s.uid, "ops", opId),
  conflict: (id: number) => doc(s.db, "users", s.uid, "conflicts", String(id)),
  conflicts: collection(s.db, "users", s.uid, "conflicts"),
  device: (id: string) => doc(s.db, "users", s.uid, "devices", id),
  devices: collection(s.db, "users", s.uid, "devices"),
  history: collection(s.db, "users", s.uid, "history"),
});

function readCursor(data: DocumentData | undefined): Cursor {
  if (!data) {
    return { ...EMPTY_CURSOR };
  }

  const n = (value: unknown, fallback: number): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

  return {
    headSeq: n(data.headSeq, 0),
    minSeq: n(data.minSeq, 0),
    epoch: n(data.epoch, 1),
    nextConflictId: n(data.nextConflictId, 1),
    openConflicts: n(data.openConflicts, 0),
  };
}

const resyncRequired = (cursor: Cursor, since: number, epoch: number | null): boolean =>
  since < cursor.minSeq || since > cursor.headSeq || (epoch !== null && epoch !== cursor.epoch);

function toChange(data: DocumentData): SyncChange {
  return {
    seq: data.seq as number,
    section: data.section as string,
    key: data.key as string,
    kind: data.kind === "DELETE" ? "DELETE" : "UPSERT",
    version: data.version as number,
    deviceId: (data.deviceId as string | null) ?? null,
    value: parse(data.valueJson),
  };
}

// What came after `since`, up to `limit`, and the watermark to continue from.
async function readChanges(s: Scope, cursor: Cursor, since: number, limit: number): Promise<Pick<ChangesPage, "changes" | "hasMore" | "watermark">> {
  const r = refs(s);
  const page = await getDocs(query(r.changes, where("seq", ">", since), where("seq", "<=", cursor.headSeq), orderBy("seq"), limitTo(limit + 1)));
  const all = page.docs.map((item) => toChange(item.data()));
  const changes = all.slice(0, limit);
  const hasMore = all.length > limit;
  const last = changes.length > 0 ? changes[changes.length - 1].seq : since;

  return { changes, hasMore, watermark: hasMore ? last : cursor.headSeq };
}

// A device writes its own row when something about it changed, and otherwise now and then.
const lastDeviceWrite = { at: 0, signature: "" };

async function touchDevice(s: Scope, fields: Record<string, unknown>, force = false): Promise<void> {
  const signature = JSON.stringify([fields.state, fields.queueDepth, fields.lastError, fields.lastPushAt ?? null]);
  const stale = Date.now() - lastDeviceWrite.at > DEVICE_WRITE_EVERY_MS;

  if (!force && !stale && signature === lastDeviceWrite.signature) {
    return;
  }

  lastDeviceWrite.at = Date.now();
  lastDeviceWrite.signature = signature;

  const device = getCurrentDevice();

  await setDoc(refs(s).device(s.deviceId), { name: device?.name ?? s.deviceId, lastSeenAt: nowIso(), ...fields }, { merge: true });
}

async function addHistory(s: Scope, entry: Omit<HistoryEntry, "at" | "deviceId">): Promise<void> {
  await setDoc(doc(refs(s).history), { at: nowIso(), deviceId: s.deviceId, ...entry });
}

// Applying a batch -----------------------------------------------------------------------------------------------

interface Live {
  exists: boolean;
  version: number;
  current: unknown;
  lastDevice: string | null;
  openConflictId: number | null;
  dirty: boolean;
}

function validate(op: SyncOperation): string | null {
  if (!SECTIONS.has(op.section)) {
    return `unknown section ${op.section}`;
  }

  if (!KEY.test(op.key)) {
    return "invalid record key";
  }

  if (typeof op.opId !== "string" || !/^[A-Za-z0-9_.:-]{1,120}$/.test(op.opId)) {
    return "invalid operation id";
  }

  if (op.kind === "UPSERT") {
    if (op.value === undefined || op.value === null) {
      return "an upsert needs a value";
    }

    if (op.section === "notes") {
      return typeof op.value === "string" && op.value.length <= 500_000 ? null : "a note must be text of at most 500000 characters";
    }

    return typeof op.value === "object" && JSON.stringify(op.value).length <= 200_000 ? null : "a record must be an object";
  }

  return op.kind === "DELETE" ? null : "unknown operation kind";
}

interface ConflictWrite {
  id: number;
  data: DocumentData;
  update: boolean;
}

// One chunk of a push, in one transaction.
async function applyChunk(s: Scope, ops: SyncOperation[]): Promise<{ results: OperationResult[]; cursor: Cursor; applied: number; conflicts: number; changed: boolean }> {
  const r = refs(s);

  return runTransaction(s.db, async (tx: Transaction) => {
    // Every read first (a Firestore transaction cannot read after it has written).
    const cursorSnap = await tx.get(r.cursor);
    const cursor = readCursor(cursorSnap.data());
    const began = cursor.headSeq;
    const before = JSON.stringify(cursor);
    const lives = new Map<string, Live>();
    const outcomes = new Map<string, DocumentData | null>();
    const openConflicts = new Map<number, DocumentData | null>();

    for (const op of ops) {
      if (validate(op) !== null) {
        continue;
      }

      if (!outcomes.has(op.opId)) {
        const snap = await tx.get(r.op(op.opId));

        outcomes.set(op.opId, snap.exists() ? snap.data() : null);
      }

      const id = recordDocId(op.section, op.key);

      if (!lives.has(id)) {
        const snap = await tx.get(r.record(op.section, op.key));
        const data = snap.exists() ? (snap.data() as StoredRecord) : null;

        lives.set(id, {
          exists: data !== null,
          version: data?.version ?? 0,
          current: data === null || data.deleted ? null : parse(data.valueJson),
          lastDevice: data?.deviceId ?? null,
          openConflictId: data?.openConflictId ?? null,
          dirty: false,
        });

        if (data?.openConflictId) {
          const conflict = await tx.get(r.conflict(data.openConflictId));

          openConflicts.set(data.openConflictId, conflict.exists() ? conflict.data() : null);
        }
      }
    }

    const results: OperationResult[] = [];
    const conflictWrites: ConflictWrite[] = [];
    const seen = new Set<string>();
    let conflicts = 0;
    let changed = false;

    for (const op of ops) {
      const problem = validate(op);

      if (problem !== null) {
        results.push({ opId: op.opId, section: op.section, key: op.key, status: "REJECTED", version: 0, error: problem });
        continue;
      }

      const id = recordDocId(op.section, op.key);
      const live = lives.get(id) as Live;
      const previous = outcomes.get(op.opId);

      // Sent before (the answer was lost): the record as it is now, and nothing changes.
      if (previous || seen.has(op.opId)) {
        results.push({
          opId: op.opId,
          section: op.section,
          key: op.key,
          status: "DUPLICATE",
          version: live.version,
          seq: typeof previous?.seq === "number" ? previous.seq : 0,
          value: live.current ?? null,
        });
        continue;
      }

      seen.add(op.opId);

      const incoming = op.kind === "DELETE" ? null : op.value;
      let base = op.baseVersion;

      // A client that does not know versions overwriting what the same device wrote last is continuing its own work.
      if (base === UNKNOWN_BASE && live.exists && live.lastDevice === s.deviceId) {
        base = live.version;
      }

      const decision: Decision = decide(op.section, op.key, live.current, live.exists, live.version, base, incoming);
      const baseKnown = base >= 0;
      let status: OperationResult["status"];
      let seq = 0;
      let conflictId: number | undefined;
      let version = live.version;

      if (decision.manual) {
        const known = live.openConflictId;
        const existing = known ? openConflicts.get(known) : null;

        if (known && existing) {
          conflictId = known;
          conflictWrites.push({
            id: known,
            update: true,
            data: {
              deviceId: s.deviceId,
              localValueJson: stringify(incoming),
              remoteValueJson: stringify(live.current),
              baseVersion: op.baseVersion,
              serverVersion: live.version,
              remoteDeviceId: live.lastDevice,
            },
          });
        } else {
          conflictId = cursor.nextConflictId;
          cursor.nextConflictId += 1;
          cursor.openConflicts += 1;
          live.openConflictId = conflictId;
          live.dirty = true;
          conflictWrites.push({
            id: conflictId,
            update: false,
            data: conflictDoc(conflictId, s, op, live, decision, null, true),
          });
        }

        status = "CONFLICT";
        conflicts += 1;
      } else if (decision.changed) {
        version = live.exists ? live.version + 1 : 1;
        cursor.headSeq += 1;
        seq = cursor.headSeq;

        const deleted = decision.value === null || decision.value === undefined;
        const nowAt = nowIso();

        tx.set(r.record(op.section, op.key), {
          section: op.section,
          key: op.key,
          version,
          deleted,
          valueJson: stringify(decision.value),
          deviceId: s.deviceId,
          openConflictId: live.openConflictId ?? null,
          updatedAt: nowAt,
        } satisfies StoredRecord);
        tx.set(r.change(seq), {
          seq,
          section: op.section,
          key: op.key,
          kind: deleted ? "DELETE" : "UPSERT",
          version,
          deviceId: s.deviceId,
          valueJson: stringify(decision.value),
          createdAt: nowAt,
        });

        // The note changed while a conflict about it waits: the conflict follows the stored text.
        if (op.section === "notes" && live.openConflictId && openConflicts.get(live.openConflictId)) {
          conflictWrites.push({
            id: live.openConflictId,
            update: true,
            data: { remoteValueJson: stringify(decision.value), serverVersion: version, remoteDeviceId: s.deviceId },
          });
        }

        live.exists = true;
        live.version = version;
        live.current = decision.value ?? null;
        live.lastDevice = s.deviceId;
        live.dirty = false;
        status = same(decision.value, incoming) ? "APPLIED" : "MERGED";
        changed = true;
      } else {
        status = same(live.current, incoming) ? "NOOP" : "MERGED";
      }

      // Two devices changed the same record from the same version and the section's rule settled it.
      if (decision.conflict && !decision.manual && baseKnown) {
        conflictId = cursor.nextConflictId;
        cursor.nextConflictId += 1;
        conflictWrites.push({ id: conflictId, update: false, data: conflictDoc(conflictId, s, op, live, decision, decision.value, false) });
      }

      tx.set(r.op(op.opId), { section: op.section, key: op.key, status, version, seq, at: nowIso() });

      const result: OperationResult = { opId: op.opId, section: op.section, key: op.key, status, version };

      if (seq > 0) {
        result.seq = seq;
      }

      if (decision.value !== undefined && status !== "NOOP") {
        result.value = decision.value ?? null;
      }

      if (conflictId !== undefined) {
        result.conflictId = conflictId;
      }

      results.push(result);
    }

    // A record that only gained an open conflict pointer is written once, at the end.
    for (const [id, live] of lives) {
      if (live.dirty) {
        const sep = id.indexOf("__");
        const section = id.slice(0, sep);
        const key = decodeURIComponent(id.slice(sep + 2));

        tx.set(r.record(section, key), {
          section,
          key,
          version: live.version,
          deleted: live.current === null,
          valueJson: stringify(live.current),
          deviceId: live.lastDevice,
          openConflictId: live.openConflictId,
          updatedAt: nowIso(),
        } satisfies StoredRecord);
      }
    }

    for (const write of conflictWrites) {
      if (write.update) {
        tx.set(r.conflict(write.id), write.data, { merge: true });
      } else {
        tx.set(r.conflict(write.id), write.data);
      }
    }

    if (JSON.stringify(cursor) !== before) {
      tx.set(r.cursor, { ...cursor });
    }

    return { results, cursor, applied: cursor.headSeq - began, conflicts, changed };
  });
}

function conflictDoc(id: number, s: Scope, op: SyncOperation, live: Live, decision: Decision, resolved: unknown, manual: boolean): DocumentData {
  const at = nowIso();

  return {
    id,
    section: op.section,
    key: op.key,
    rule: decision.rule,
    state: manual ? "DETECTED" : "RESOLVED",
    createdAt: at,
    deviceId: s.deviceId,
    remoteDeviceId: live.lastDevice,
    baseVersion: op.baseVersion,
    serverVersion: live.version,
    localValueJson: stringify(op.kind === "DELETE" ? null : op.value),
    remoteValueJson: stringify(live.current),
    resolvedValueJson: manual ? null : stringify(resolved),
    resolution: manual ? null : "AUTO",
    resolvedAt: manual ? null : at,
  };
}

function toConflict(data: DocumentData): ConflictRecord {
  const text = (value: unknown): string | null => (typeof value === "string" ? (parse(value) as string | null) : null);

  return {
    id: data.id as number,
    section: data.section as string,
    key: data.key as string,
    rule: data.rule as string,
    state: data.state as ConflictRecord["state"],
    createdAt: data.createdAt as string,
    deviceId: (data.deviceId as string | null) ?? null,
    remoteDeviceId: (data.remoteDeviceId as string | null) ?? null,
    baseVersion: data.baseVersion as number,
    serverVersion: data.serverVersion as number,
    localValue: text(data.localValueJson),
    remoteValue: text(data.remoteValueJson),
    resolvedValue: text(data.resolvedValueJson),
    resolution: (data.resolution as string | null) ?? null,
    resolvedAt: (data.resolvedAt as string | null) ?? null,
  };
}

// The client ---------------------------------------------------------------------------------------------------

export const firestoreSyncClient = {
  heartbeat(body: { watermark: number; queueDepth: number; state: string; appVersion: string; lastError?: string | null }): Promise<HeartbeatResponse> {
    return guarded(async () => {
      const s = scope();
      const cursor = readCursor((await getDoc(refs(s).cursor)).data());

      await touchDevice(s, {
        lastHeartbeatAt: nowIso(),
        watermark: body.watermark,
        queueDepth: body.queueDepth,
        state: body.state,
        appVersion: body.appVersion,
        lastError: body.lastError ?? null,
        ...(body.lastError ? { lastErrorAt: nowIso() } : {}),
      });

      return {
        headSeq: cursor.headSeq,
        epoch: cursor.epoch,
        serverTime: nowIso(),
        behind: body.watermark >= 0 && cursor.headSeq > body.watermark,
        pendingConflicts: cursor.openConflicts,
      };
    });
  },

  snapshot(): Promise<SnapshotResponse> {
    return guarded(async () => {
      const s = scope();
      const r = refs(s);
      // The cursor first: a record written meanwhile is simply delivered again by the feed (applying is idempotent).
      const cursor = readCursor((await getDoc(r.cursor)).data());
      const page = await getDocs(query(r.records, where("deleted", "==", false)));
      const records = page.docs
        .map((item) => item.data() as StoredRecord)
        .filter((record) => record.section !== "xp")
        .map((record) => ({ section: record.section, key: record.key, version: record.version, value: parse(record.valueJson) }))
        .sort((a, b) => (a.section === b.section ? a.key.localeCompare(b.key) : a.section.localeCompare(b.section)));

      await touchDevice(s, { lastPullAt: nowIso(), watermark: cursor.headSeq });

      return { headSeq: cursor.headSeq, epoch: cursor.epoch, watermark: cursor.headSeq, records };
    });
  },

  changes(since: number, epoch: number | null): Promise<ChangesPage> {
    return guarded(async () => {
      const s = scope();
      const cursor = readCursor((await getDoc(refs(s).cursor)).data());

      if (resyncRequired(cursor, since, epoch)) {
        return { headSeq: cursor.headSeq, epoch: cursor.epoch, resyncRequired: true, changes: [], hasMore: false, watermark: since };
      }

      const page = await readChanges(s, cursor, since, Math.min(200, MAX_PAGE));

      if (page.changes.length > 0) {
        await touchDevice(s, { lastPullAt: nowIso(), watermark: page.watermark });
      }

      return { headSeq: cursor.headSeq, epoch: cursor.epoch, resyncRequired: false, ...page };
    });
  },

  push(body: { since: number; epoch: number | null; queueDepth: number; state: string; ops: SyncOperation[] }): Promise<PushResponse> {
    return guarded(async () => {
      if (body.ops.length > MAX_OPERATIONS) {
        throw new StorageError("PAYLOAD_TOO_LARGE", `No máximo ${MAX_OPERATIONS} operações por envio`);
      }

      const s = scope();
      const results: OperationResult[] = [];
      let cursor: Cursor = readCursor((await getDoc(refs(s).cursor)).data());
      let applied = 0;
      let conflicts = 0;
      let changed = false;

      for (let index = 0; index < body.ops.length; index += CHUNK) {
        const chunk = await applyChunk(s, body.ops.slice(index, index + CHUNK));

        results.push(...chunk.results);
        cursor = chunk.cursor;
        applied += chunk.applied;
        conflicts += chunk.conflicts;
        changed ||= chunk.changed;
      }

      const resync = body.since >= 0 && resyncRequired(cursor, body.since, body.epoch);
      const page = body.since >= 0 && !resync ? await readChanges(s, cursor, body.since, MAX_PAGE) : { changes: [] as SyncChange[], hasMore: false, watermark: body.since };

      if (body.ops.length > 0) {
        await touchDevice(s, { lastPushAt: nowIso(), queueDepth: body.queueDepth, state: body.state, watermark: page.watermark >= 0 ? page.watermark : cursor.headSeq }, true);

        for (const result of results) {
          if (result.conflictId !== undefined) {
            await addHistory(s, { kind: "conflict-detected", section: result.section, key: result.key, conflictId: result.conflictId, status: result.status });
          }
        }

        if (applied > 0) {
          await addHistory(s, { kind: "sync", operation: "push", section: body.ops[0].section, status: "OK", records: applied });
        }
      }

      return {
        headSeq: cursor.headSeq,
        epoch: cursor.epoch,
        resyncRequired: resync,
        changes: page.changes,
        hasMore: page.hasMore,
        watermark: page.watermark,
        results,
        applied,
        conflicts,
      } satisfies PushResponse;
    });
  },

  conflicts(state: "DETECTED" | "RESOLVED"): Promise<ConflictRecord[]> {
    return guarded(async () => {
      const s = scope();
      const page = await getDocs(query(refs(s).conflicts, where("state", "==", state), orderBy("id", "desc"), limitTo(200)));

      return page.docs.map((item) => toConflict(item.data())).filter((item) => item.section !== "xp");
    });
  },

  resolve(id: number, body: { choice: ResolveChoice; value?: string }): Promise<ResolveResponse> {
    return guarded(async () => {
      if (!["local", "remote", "custom"].includes(body.choice)) {
        throw new StorageError("INVALID_DATA", "choice must be local, remote or custom");
      }

      if (body.choice === "custom" && (typeof body.value !== "string" || body.value.trim() === "")) {
        throw new StorageError("INVALID_DATA", "a custom resolution needs the merged text");
      }

      if (body.choice === "custom" && (body.value as string).length > 500_000) {
        throw new StorageError("PAYLOAD_TOO_LARGE", "The merged text is too large");
      }

      const s = scope();
      const r = refs(s);

      return runTransaction(s.db, async (tx: Transaction) => {
        const conflictSnap = await tx.get(r.conflict(id));
        const conflict = conflictSnap.exists() ? conflictSnap.data() : null;

        if (conflict === null || conflict.state !== "DETECTED") {
          throw new StorageError("NOT_FOUND", `Não há um conflito aberto ${id}`);
        }

        const cursorSnap = await tx.get(r.cursor);
        const recordSnap = await tx.get(r.record(conflict.section as string, conflict.key as string));
        const cursor = readCursor(cursorSnap.data());
        const stored = recordSnap.exists() ? (recordSnap.data() as StoredRecord) : null;
        const chosen = body.choice === "local" ? parse(conflict.localValueJson) : body.choice === "remote" ? parse(conflict.remoteValueJson) : (body.value as string);
        const current = stored === null || stored.deleted ? null : parse(stored.valueJson);
        const decision = decide(conflict.section as string, conflict.key as string, current, stored !== null, stored?.version ?? 0, stored?.version ?? 0, chosen);
        let version = stored?.version ?? 0;
        let status: ResolveResponse["status"] = "NOOP";

        if (decision.changed) {
          version = stored ? stored.version + 1 : 1;
          cursor.headSeq += 1;

          const deleted = decision.value === null || decision.value === undefined;
          const at = nowIso();

          tx.set(r.record(conflict.section as string, conflict.key as string), {
            section: conflict.section,
            key: conflict.key,
            version,
            deleted,
            valueJson: stringify(decision.value),
            deviceId: s.deviceId,
            openConflictId: null,
            updatedAt: at,
          });
          tx.set(r.change(cursor.headSeq), {
            seq: cursor.headSeq,
            section: conflict.section,
            key: conflict.key,
            kind: deleted ? "DELETE" : "UPSERT",
            version,
            deviceId: s.deviceId,
            valueJson: stringify(decision.value),
            createdAt: at,
          });
          status = same(decision.value, chosen) ? "APPLIED" : "MERGED";
        } else if (stored) {
          tx.set(r.record(conflict.section as string, conflict.key as string), { openConflictId: null }, { merge: true });
        }

        cursor.openConflicts = Math.max(0, cursor.openConflicts - 1);
        tx.set(r.cursor, { ...cursor });
        tx.set(r.conflict(id), { state: "RESOLVED", resolution: body.choice, resolvedValueJson: stringify(chosen), resolvedAt: nowIso() }, { merge: true });

        return {
          conflictId: id,
          section: conflict.section as string,
          key: conflict.key as string,
          status,
          version,
          value: chosen ?? null,
          headSeq: cursor.headSeq,
        } satisfies ResolveResponse;
      }).then(async (answer) => {
        await addHistory(s, { kind: "conflict-resolved", section: answer.section, key: answer.key, conflictId: id, resolution: body.choice });

        return answer;
      });
    });
  },

  diagnostics(): Promise<SyncDiagnosticsResponse> {
    return guarded(async () => {
      const s = scope();
      const r = refs(s);
      const cursor = readCursor((await getDoc(r.cursor)).data());
      const [devices, records, changes, open, resolved] = await Promise.all([
        getDocs(r.devices),
        getCountFromServer(query(r.records, where("deleted", "==", false))),
        getCountFromServer(r.changes),
        getCountFromServer(query(r.conflicts, where("state", "==", "DETECTED"))),
        getCountFromServer(query(r.conflicts, where("state", "==", "RESOLVED"))),
      ]);
      const rows: Array<DocumentData & { id: string }> = devices.docs.map((item) => ({ ...(item.data() as DocumentData), id: item.id }));
      const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
      const lastHeartbeatAt = rows.map((row) => text(row.lastHeartbeatAt)).filter((value): value is string => value !== null).sort().pop() ?? null;

      return {
        currentDeviceId: s.deviceId,
        headSeq: cursor.headSeq,
        minSeq: cursor.minSeq,
        epoch: cursor.epoch,
        serverTime: nowIso(),
        records: records.data().count,
        changes: changes.data().count,
        openConflicts: open.data().count,
        resolvedConflicts: resolved.data().count,
        devicesCount: rows.length,
        lastHeartbeatAt,
        devices: rows.map((row) => ({
          deviceId: row.id,
          name: text(row.name) ?? row.id,
          current: row.id === s.deviceId,
          lastSeenAt: text(row.lastSeenAt),
          watermark: typeof row.watermark === "number" ? row.watermark : -1,
          lag: typeof row.watermark === "number" && row.watermark >= 0 ? Math.max(0, cursor.headSeq - row.watermark) : cursor.headSeq,
          lastActiveAt: text(row.lastActiveAt) ?? text(row.lastSeenAt),
          lastHeartbeatAt: text(row.lastHeartbeatAt),
          lastPullAt: text(row.lastPullAt),
          lastPushAt: text(row.lastPushAt),
          state: text(row.state),
          queueDepth: typeof row.queueDepth === "number" ? row.queueDepth : 0,
          appVersion: text(row.appVersion),
          lastError: text(row.lastError),
          lastErrorAt: text(row.lastErrorAt),
        })),
      };
    });
  },

  history(device: string | null, limit: number): Promise<HistoryEntry[]> {
    return guarded(async () => {
      const s = scope();
      const r = refs(s);
      const page = await getDocs(query(r.history, ...(device === null ? [] : [where("deviceId", "==", device)]), orderBy("at", "desc"), limitTo(Math.max(1, Math.min(limit, 500)))));

      return page.docs.map((item) => item.data() as HistoryEntry);
    });
  },
};

// Exposed for tests and the migration tool.
export { REPLACE };
