import type { OperationResult, SyncChange, SyncClient, SyncOperation } from "./syncClient";
import { explodeSnapshot, isBaselineReview, isSeed, recordId, signatureOf, splitId, withRecords } from "./syncRecords";
import type { SyncRecord } from "./syncRecords";
import type { BackupFile, MasterySection, SnapshotPayload } from "./schema";

// Sync model v3, the browser's side.
//
// The bridge keeps the learner's data as versioned LOGICAL RECORDS and a feed of changes with a position
// (a sequence number). This engine keeps, per record, the version and the fingerprint of what this browser
// last agreed on with the server (the BASELINE), and the position it has read the feed up to (the WATERMARK).
//
//   what changed here   = the records whose fingerprint differs from the baseline   -> operations (push)
//   what changed there  = the feed after the watermark                               -> applied to the browser
//
// Two devices that change DIFFERENT records never meet: each pushes its own, each pulls the other's. The server
// is only asked to decide when two devices changed the SAME record from the same version, and then it applies
// the rule of the section (the response says what to keep). Nothing is overwritten blindly and nothing waits
// for a person unless the server says so (a note).
//
// Every network wait is a place where the learner may keep studying, so the browser's data is read again,
// and only records that are still what was sent are replaced, after it (see `settle`).
//
// This file must not import the stores (they read the browser's storage when first imported): the app's
// browser provider, the stores' reload signal and the mastery source arrive through `EngineDeps`.

interface HeldEntry {
  sig: string;
  version: number;
  kind: "conflict" | "rejected";
}

export interface EngineMeta {
  version: 3;
  epoch: number | null;
  // The feed has been applied up to here; null until the first snapshot.
  watermark: number | null;
  // The server's last known head, to tell "up to date" from "behind".
  head: number;
  // id -> [version, fingerprint] of the last state both sides agreed on.
  records: Record<string, [number, string]>;
  // id -> a local value that is not sent again until it changes here: refused by the server ("rejected": a newer
  // version of the record from the server replaces it) or put in a conflict a person has to settle ("conflict":
  // never replaced by the feed; only the person's decision, here or on another device, ends it).
  held: Record<string, HeldEntry>;
  lastSyncedAt: string | null;
}

export interface EngineDeps {
  client: SyncClient;
  // The browser's data (with the exercise's concept filled in, the way the bridge files it).
  readLocal(): Promise<BackupFile | null>;
  writeLocal(snapshot: SnapshotPayload): Promise<void>;
  emptySnapshot(): BackupFile;
  // Makes the stores write what they hold now / read what the browser's storage holds now.
  flush(): void;
  reloadStores(): void;
  mastery(): MasterySection | undefined;
  deviceId(): string;
  loadMeta(): EngineMeta | null;
  saveMeta(meta: EngineMeta): void;
}

type CycleOutcome = "synced" | "pushed" | "pulled" | "both";

export interface CycleResult {
  outcome: CycleOutcome;
  pushed: number;
  pulled: number;
  conflicts: number;
  // Operations still waiting (edits made while the cycle ran, or held back).
  pending: number;
  headSeq: number;
  watermark: number;
}

const MAX_ROUNDS = 6;

export function freshMeta(): EngineMeta {
  return { version: 3, epoch: null, watermark: null, head: 0, records: {}, held: {}, lastSyncedAt: null };
}

export function createEngine(deps: EngineDeps) {
  let meta: EngineMeta = deps.loadMeta() ?? freshMeta();

  const persist = (): void => deps.saveMeta(meta);

  // The browser's records as the engine sees them right now.
  async function readRecords(): Promise<Map<string, SyncRecord>> {
    deps.flush();

    return explodeSnapshot(await deps.readLocal(), deps.mastery());
  }

  // Operations: what this browser has that the baseline does not.
  function capture(records: Map<string, SyncRecord>): { ops: SyncOperation[]; sent: Map<string, { id: string; sig: string }> } {
    const ops: SyncOperation[] = [];
    const sent = new Map<string, { id: string; sig: string }>();
    const device = deps.deviceId();

    for (const [id, record] of records) {
      const sig = signatureOf(record.value);
      const known = meta.records[id];

      if ((known && known[1] === sig) || meta.held[id]?.sig === sig || (!known && isSeed(record)) || isBaselineReview(record, records)) {
        continue;
      }

      const baseVersion = known ? known[0] : 0;
      const opId = `${device}:${signatureOf([id, baseVersion, sig])}`;

      ops.push({ opId, section: record.section, key: record.key, kind: "UPSERT", baseVersion, value: record.value });
      sent.set(opId, { id, sig });
    }

    // A note that was emptied here is a deletion; nothing else is ever deleted by a device.
    for (const [id, known] of Object.entries(meta.records)) {
      const { section, key } = splitId(id);

      if (section !== "notes" || records.has(id)) {
        continue;
      }

      const opId = `${device}:${signatureOf([id, known[0], "deleted"])}`;

      if (meta.held[id]?.sig === "deleted") {
        continue;
      }

      ops.push({ opId, section, key, kind: "DELETE", baseVersion: known[0] });
      sent.set(opId, { id, sig: "deleted" });
    }

    return { ops, sent };
  }

  // Applies, to the browser, the records it should adopt, and returns the baseline they now have. It reads the
  // browser's data again first: whatever was edited while the network answered stays.
  async function settle(
    adopt: Map<string, { value: unknown; version: number; sentSig?: string }>,
    baselineOnly: Map<string, [number, string]>,
  ): Promise<number> {
    const current = await readRecords();
    const writes = new Map<string, unknown | null>();

    for (const [id, item] of adopt) {
      const here = current.get(id);
      const hereSig = here ? signatureOf(here.value) : null;

      // Replaced only when the browser still holds what the server's answer is about: nothing yet (a new
      // record), the baseline, the value that was sent, or a value that is a seed.
      const known = meta.records[id];
      const untouched =
        here === undefined ||
        (known !== undefined && hereSig === known[1]) ||
        (item.sentSig !== undefined && hereSig === item.sentSig) ||
        (known === undefined && here !== undefined && isSeed(here)) ||
        meta.held[id] !== undefined;

      if (untouched) {
        writes.set(id, item.value === undefined || item.value === null ? null : item.value);
      } else {
        // Changed here since: it is sent again, from the version the server has now.
        meta.records[id] = [item.version, item.sentSig ?? hereSig ?? ""];
      }
    }

    let applied = 0;

    if (writes.size > 0) {
      deps.flush();

      const base = deps.emptySnapshot();
      const next = withRecords(await deps.readLocal(), writes, base);

      await deps.writeLocal(next);
      deps.reloadStores();
      applied = writes.size;

      const after = explodeSnapshot(await deps.readLocal(), undefined);

      for (const id of writes.keys()) {
        const item = adopt.get(id);
        const record = after.get(id);

        if (item === undefined) {
          continue;
        }

        if (record === undefined) {
          delete meta.records[id];
        } else {
          meta.records[id] = [item.version, signatureOf(record.value)];
        }

        delete meta.held[id];
      }
    }

    for (const [id, entry] of baselineOnly) {
      meta.records[id] = entry;
    }

    return applied;
  }

  // The server's answer about the feed: what to adopt, what is only news about a version.
  async function applyChanges(changes: SyncChange[]): Promise<number> {
    if (changes.length === 0) {
      return 0;
    }

    const current = await readRecords();
    const adopt = new Map<string, { value: unknown; version: number }>();

    for (const change of changes) {
      if (change.section === "mastery") {
        continue;
      }

      const id = recordId(change.section, change.key);
      const known = meta.records[id];

      if (known && change.version <= known[0]) {
        continue;
      }

      const here = current.get(id);
      const hereSig = here ? signatureOf(here.value) : null;
      const incoming = change.kind === "DELETE" ? null : change.value;
      const incomingSig = incoming === null ? "deleted" : signatureOf(incoming);
      const clean =
        here === undefined ||
        hereSig === incomingSig ||
        (known !== undefined && hereSig === known[1]) ||
        (known === undefined && isSeed(here)) ||
        (meta.held[id]?.kind === "rejected" && change.version > meta.held[id].version);

      if (clean) {
        adopt.set(id, { value: incoming, version: change.version });
      }
      // else: edited here too, and not sent yet: it goes out from its old version and the server merges it.
    }

    return settle(adopt, new Map());
  }

  // First contact (or the server's data was reset): the server's records are matched with the browser's.
  async function mergeSnapshot(): Promise<number> {
    const snapshot = await deps.client.snapshot();
    const current = await readRecords();
    const adopt = new Map<string, { value: unknown; version: number }>();
    const baselineOnly = new Map<string, [number, string]>();
    const onServer = new Set<string>();

    for (const record of snapshot.records) {
      const id = recordId(record.section, record.key);
      const sig = signatureOf(record.value);
      const here = current.get(id);
      const hereSig = here ? signatureOf(here.value) : null;
      const known = meta.records[id];

      onServer.add(id);

      if (record.section === "mastery") {
        // Mastery is never written by this merge (its source is the stores, not localStorage): it only gets a baseline,
        // so a second device does not send back what the server already has.
        if (here === undefined || hereSig === sig || isSeed(here)) {
          baselineOnly.set(id, [record.version, sig]);
        }
        continue;
      }

      if (hereSig === sig) {
        baselineOnly.set(id, [record.version, sig]);
      } else if (here === undefined || (known !== undefined && hereSig === known[1]) || (known === undefined && isSeed(here))) {
        adopt.set(id, { value: record.value, version: record.version });
      }
      // else: edited here too (or never synced and different): it is sent from the version this browser knew
      // (0 when none), and the server merges.
    }

    for (const id of Object.keys(meta.records)) {
      if (!onServer.has(id) && !(splitId(id).section === "mastery")) {
        delete meta.records[id];
      }
    }

    meta.epoch = snapshot.epoch;
    meta.watermark = snapshot.watermark;
    meta.head = snapshot.headSeq;

    return settle(adopt, baselineOnly);
  }

  async function handleResults(results: OperationResult[], sent: Map<string, { id: string; sig: string }>): Promise<number> {
    const adopt = new Map<string, { value: unknown; version: number; sentSig?: string }>();
    const baselineOnly = new Map<string, [number, string]>();
    let conflicts = 0;

    for (const result of results) {
      const item = sent.get(result.opId);

      if (item === undefined) {
        continue;
      }

      switch (result.status) {
        case "APPLIED":
        case "NOOP":
        case "DUPLICATE":
          // A duplicate (sent before, the answer was lost) carries the record as it is now: unless that is what was
          // sent, it was merged, and the browser adopts what the server kept.
          if (result.status === "DUPLICATE" && result.value !== undefined && (result.value === null ? "deleted" : signatureOf(result.value)) !== item.sig) {
            adopt.set(item.id, { value: result.value, version: result.version, sentSig: item.sig });
          } else if (item.sig === "deleted") {
            delete meta.records[item.id];
            delete meta.held[item.id];
          } else {
            baselineOnly.set(item.id, [result.version, item.sig]);
            delete meta.held[item.id];
          }

          break;
        case "MERGED":
          // The server kept something other than what was sent: the browser adopts it (unless edited since).
          adopt.set(item.id, { value: result.value ?? null, version: result.version, sentSig: item.sig });
          break;
        case "CONFLICT":
          conflicts += 1;
          meta.held[item.id] = { sig: item.sig, version: result.version, kind: "conflict" };
          break;
        case "REJECTED":
          meta.held[item.id] = { sig: item.sig, version: result.version, kind: "rejected" };
          console.warn(`DevLife sync: o servidor recusou ${item.id}: ${result.error ?? "dado inválido"}`);
          break;
        default:
          break;
      }
    }

    await settle(adopt, baselineOnly);

    return conflicts;
  }

  // One round of synchronization: what changed here goes out, what changed elsewhere comes in, until both
  // sides have nothing left for each other (or MAX_ROUNDS, when the learner keeps changing things).
  async function cycle(state: string): Promise<CycleResult> {
    let pushed = 0;
    let pulled = 0;
    let conflicts = 0;

    if (meta.watermark === null) {
      pulled += await mergeSnapshot();
      persist();
    }

    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const { ops, sent } = capture(await readRecords());

      if (ops.length === 0) {
        const page = await deps.client.changes(meta.watermark ?? 0, meta.epoch);

        if (page.resyncRequired) {
          pulled += await mergeSnapshot();
          persist();
          continue;
        }

        pulled += await applyChanges(page.changes);
        meta.watermark = page.watermark;
        meta.head = page.headSeq;
        persist();

        if (page.hasMore) {
          continue;
        }

        break;
      }

      const response = await deps.client.push({ since: meta.watermark ?? 0, epoch: meta.epoch, queueDepth: ops.length, state, ops });

      if (response.resyncRequired) {
        pulled += await mergeSnapshot();
        persist();
        continue;
      }

      conflicts += await handleResults(response.results, sent);
      pushed += response.results.filter((result) => result.status === "APPLIED" || result.status === "MERGED").length;
      pulled += await applyChanges(response.changes);
      meta.watermark = response.watermark;
      meta.head = response.headSeq;
      meta.epoch = response.epoch;
      persist();
    }

    // What is still waiting, counted again: a record edited during the last round shows up here.
    const pending = capture(await readRecords()).ops.length;
    meta.lastSyncedAt = new Date().toISOString();
    persist();

    return {
      outcome: pushed > 0 && pulled > 0 ? "both" : pushed > 0 ? "pushed" : pulled > 0 ? "pulled" : "synced",
      pushed,
      pulled,
      conflicts,
      pending,
      headSeq: meta.head,
      watermark: meta.watermark ?? 0,
    };
  }

  return {
    cycle,
    meta: (): EngineMeta => meta,
    // How many records wait to be sent, without sending anything.
    async pendingCount(): Promise<number> {
      return capture(await readRecords()).ops.length;
    },
    // The records the server holds a conflict about, as record ids.
    heldConflicts: (): string[] => Object.entries(meta.held).filter(([, entry]) => entry.kind === "conflict").map(([id]) => id),

    // A person settled a conflict: the record becomes the agreed value at once (no reload, no waiting for the feed)
    // and is no longer held, so from here it synchronizes like any other. `shown` are the texts the person was
    // looking at: if this browser's text is none of them (it was edited meanwhile) it is NOT overwritten; it is
    // only released, and goes out as the change it is.
    async resolveHeld(id: string, value: unknown, version: number, shown: unknown[]): Promise<"applied" | "kept-edit"> {
      const here = (await readRecords()).get(id);
      const shownSigs = new Set(shown.filter((text) => text !== null && text !== undefined).map((text) => signatureOf(text)));
      const edited = here !== undefined && !shownSigs.has(signatureOf(here.value));

      if (edited) {
        delete meta.held[id];
        persist();

        return "kept-edit";
      }

      const base = deps.emptySnapshot();
      const next = withRecords(await deps.readLocal(), new Map([[id, value === undefined ? null : value]]), base);

      await deps.writeLocal(next);
      deps.reloadStores();

      const after = (await readRecords()).get(id);

      if (after === undefined) {
        delete meta.records[id];
      } else {
        meta.records[id] = [version, signatureOf(after.value)];
      }

      delete meta.held[id];
      persist();

      return "applied";
    },

    // Conflicts that are held here but are no longer open on the server (another device settled them): the agreed
    // value is adopted, unless this browser's text was edited since, in which case it is only released.
    async releaseResolved(open: ReadonlySet<string>): Promise<number> {
      const stale = Object.entries(meta.held).filter(([id, entry]) => entry.kind === "conflict" && !open.has(id));

      if (stale.length === 0) {
        return 0;
      }

      const snapshot = await deps.client.snapshot();
      const current = await readRecords();
      const adopt = new Map<string, { value: unknown; version: number }>();

      for (const [id, entry] of stale) {
        const here = current.get(id);
        const edited = here !== undefined && signatureOf(here.value) !== entry.sig;

        if (edited) {
          delete meta.held[id];
          continue;
        }

        const record = snapshot.records.find((item) => recordId(item.section, item.key) === id);

        adopt.set(id, { value: record?.value ?? null, version: record?.version ?? meta.records[id]?.[0] ?? 0 });
      }

      const applied = await settle(adopt, new Map());

      persist();

      return applied;
    },

    // Reads the server's records again at the next cycle (a snapshot MERGE: what is clean here is brought up to
    // date, what was edited here is sent, nothing is replaced blindly, held conflicts stay held).
    forceResync(): void {
      meta.watermark = null;
      persist();
    },

    // Forgets what was agreed (after an explicit replace of either side): the next cycle starts from a snapshot.
    reset(): void {
      meta = freshMeta();
      persist();
    },
    noteHead(head: number, epoch: number | null): void {
      meta.head = head;

      if (epoch !== null && meta.epoch === null) {
        meta.epoch = epoch;
      }
    },
    isBehind: (): boolean => meta.watermark === null || meta.head > meta.watermark,
  };
}

export type SyncEngine = ReturnType<typeof createEngine>;
