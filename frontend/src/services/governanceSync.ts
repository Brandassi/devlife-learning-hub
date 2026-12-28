import { isFirebaseMode, usesJavaBridge } from "../persistence/config";

// How the governance exercises and the War Room Lab reach the Java bridge (MySQL). The browser's localStorage stays
// the immediate cache (offline first): an action is saved there first and only then sent, in the background. What
// is sent is always the whole set the device holds (plus what was cleared on purpose, and when), so a failed sync is
// healed by the next one, and the bridge answers with what it holds so the device converges on it. What was cleared
// comes back as tombstones: a device that still holds an older copy of it drops that copy instead of sending it again.

export type GovernanceChannel = "incidents" | "audits" | "activities";

const ROUTES: Record<GovernanceChannel, { sync: string; read: string; field: string }> = {
  incidents: { sync: "incidents/sync", read: "incidents", field: "resolutions" },
  audits: { sync: "governance/audits/sync", read: "governance/audits", field: "audits" },
  activities: { sync: "governance/activities/sync", read: "governance/activities", field: "activities" },
};

export const GOVERNANCE_PENDING_KEY = "devlife.governance_sync_pending.v1";

// A record cleared on purpose, and when (the clock of the device that cleared it).
export interface PendingRemoval {
  id: string;
  removedAt: string;
}

export type GovernanceTombstone = PendingRemoval;

// What the bridge answers to a sync or a read: the records, what was cleared, and the rest of the answer (the streak).
export interface GovernanceReply {
  records: unknown[];
  removed: GovernanceTombstone[];
  payload: Record<string, unknown>;
}

export interface GovernanceTransport {
  push(
    channel: GovernanceChannel,
    records: readonly unknown[],
    removed: readonly PendingRemoval[],
    extra?: Record<string, unknown>,
  ): Promise<GovernanceReply>;
  pull(channel: GovernanceChannel, userId: string): Promise<GovernanceReply>;
}

function replyOf(channel: GovernanceChannel, payload: unknown): GovernanceReply {
  const body = (payload ?? {}) as Record<string, unknown>;
  const list = body[ROUTES[channel].field];

  if (!Array.isArray(list)) {
    throw new Error(`O servidor respondeu sem a lista "${ROUTES[channel].field}".`);
  }

  const removed = Array.isArray(body.removed)
    ? body.removed.filter(
        (item): item is GovernanceTombstone =>
          typeof (item as GovernanceTombstone | null)?.id === "string" &&
          typeof (item as GovernanceTombstone).removedAt === "string" &&
          !Number.isNaN(Date.parse((item as GovernanceTombstone).removedAt)),
      )
    : [];

  return { records: list, removed, payload: body };
}

const httpTransport: GovernanceTransport = {
  async push(channel, records, removed, extra) {
    // Imported on use: nothing of the session machinery is needed while the app runs on the browser's data alone.
    const { api } = await import("../platform/auth/authClient");
    const route = ROUTES[channel];
    const payload = await api<unknown>(route.sync, {
      method: "POST",
      body: { [route.field]: records, remove: removed, ...extra },
    });

    return replyOf(channel, payload);
  },
  async pull(channel, userId) {
    const { api } = await import("../platform/auth/authClient");
    const payload = await api<unknown>(`${ROUTES[channel].read}/${encodeURIComponent(userId)}`);

    return replyOf(channel, payload);
  },
};

// Cloud Firestore (the Firebase mode), loaded on first use: its SDK is not part of a local or MySQL build.
const firestoreTransport: GovernanceTransport = {
  async push(channel, records, removed, extra) {
    return (await import("../persistence/firestore/firestoreGovernance")).firestoreGovernanceTransport.push(channel, records, removed, extra);
  },
  async pull(channel, userId) {
    return (await import("../persistence/firestore/firestoreGovernance")).firestoreGovernanceTransport.pull(channel, userId);
  },
};

let transport: GovernanceTransport | null = null;
let overridden = false;

// Replaces how records travel (tests); without an argument the mode decides again.
export function setGovernanceTransport(custom?: GovernanceTransport): void {
  transport = custom ?? null;
  overridden = custom !== undefined;
}

function currentTransport(): GovernanceTransport {
  return transport ?? (isFirebaseMode() ? firestoreTransport : httpTransport);
}

// Without a shared copy (storage.mode=local) there is nothing to send to: the browser's copy is all there is.
export function isGovernanceSyncEnabled(): boolean {
  return overridden || usesJavaBridge() || isFirebaseMode();
}

export function pushGovernanceRecords(
  channel: GovernanceChannel,
  records: readonly unknown[],
  removed: readonly PendingRemoval[],
  extra?: Record<string, unknown>,
): Promise<GovernanceReply> {
  return currentTransport().push(channel, records, removed, extra);
}

export function pullGovernanceRecords(channel: GovernanceChannel, userId: string): Promise<GovernanceReply> {
  return currentTransport().pull(channel, userId);
}

// Removals made while the bridge could not be reached ------------------------------------------------------------

function readPending(): Record<GovernanceChannel, PendingRemoval[]> {
  const empty: Record<GovernanceChannel, PendingRemoval[]> = { incidents: [], audits: [], activities: [] };

  try {
    const raw = window.localStorage.getItem(GOVERNANCE_PENDING_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return empty;
    }

    for (const channel of Object.keys(empty) as GovernanceChannel[]) {
      const entries = (parsed as Record<string, unknown>)[channel];

      if (!Array.isArray(entries)) {
        continue;
      }

      for (const entry of entries) {
        if (typeof entry === "string") {
          // Written before the moment was kept: it is as old as this reading.
          empty[channel].push({ id: entry, removedAt: new Date().toISOString() });
        } else if (
          typeof (entry as PendingRemoval | null)?.id === "string" &&
          !Number.isNaN(Date.parse((entry as PendingRemoval).removedAt))
        ) {
          empty[channel].push({ id: (entry as PendingRemoval).id, removedAt: (entry as PendingRemoval).removedAt });
        }
      }
    }
  } catch (error) {
    console.error("[devlife] Não foi possível ler as remoções pendentes de governança:", error);
  }

  return empty;
}

function writePending(pending: Record<GovernanceChannel, PendingRemoval[]>): void {
  try {
    window.localStorage.setItem(GOVERNANCE_PENDING_KEY, JSON.stringify(pending));
  } catch (error) {
    console.error("[devlife] Não foi possível salvar as remoções pendentes de governança:", error);
  }
}

export function getPendingRemovals(channel: GovernanceChannel): PendingRemoval[] {
  return readPending()[channel];
}

// Clearing again keeps the later moment: that is the one that says which copies it covers.
export function queueRemovals(channel: GovernanceChannel, ids: readonly string[], at: Date = new Date()): void {
  if (ids.length === 0) {
    return;
  }

  const pending = readPending();
  const kept = pending[channel].filter((entry) => !ids.includes(entry.id));

  pending[channel] = [...kept, ...ids.map((id) => ({ id, removedAt: at.toISOString() }))];
  writePending(pending);
}

export function settleRemovals(channel: GovernanceChannel, ids: readonly string[]): void {
  if (ids.length === 0) {
    return;
  }

  const pending = readPending();

  pending[channel] = pending[channel].filter((entry) => !ids.includes(entry.id));
  writePending(pending);
}

// What the bridge says was cleared: the copies this device holds that are not newer than that are dropped.
export function dropClearedRecords<T>(
  records: Record<string, T>,
  tombstones: readonly GovernanceTombstone[],
  momentOf: (record: T) => string,
): { records: Record<string, T>; changed: boolean } {
  const kept = { ...records };
  let changed = false;

  for (const tombstone of tombstones) {
    const record = kept[tombstone.id];

    if (record !== undefined && Date.parse(momentOf(record)) <= Date.parse(tombstone.removedAt)) {
      delete kept[tombstone.id];
      changed = true;
    }
  }

  return { records: kept, changed };
}

// A record that was saved again later wins over the other copy of itself.
export function newerOf<T>(local: T | undefined, remote: T, momentOf: (record: T) => string): T {
  return local === undefined || Date.parse(momentOf(remote)) > Date.parse(momentOf(local)) ? remote : local;
}

// One sync at a time per channel, in the order the actions happened: the last one always sends the latest state.
const chains: Record<GovernanceChannel, Promise<void>> = {
  incidents: Promise.resolve(),
  audits: Promise.resolve(),
  activities: Promise.resolve(),
};

// Channels whose last send did not finish. Boot only syncs these, so an idle session costs no Firestore transaction.
export const GOVERNANCE_DIRTY_KEY = "devlife.governance_dirty.v1";
const CHANNEL_NAMES: readonly GovernanceChannel[] = ["incidents", "audits", "activities"];

function readDirty(): GovernanceChannel[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(GOVERNANCE_DIRTY_KEY) ?? "[]");
    return Array.isArray(parsed) ? CHANNEL_NAMES.filter((channel) => parsed.includes(channel)) : [];
  } catch {
    return [];
  }
}

function setDirty(channel: GovernanceChannel, dirty: boolean): void {
  const channels = new Set(readDirty());

  if (dirty) channels.add(channel);
  else channels.delete(channel);

  window.localStorage.setItem(GOVERNANCE_DIRTY_KEY, JSON.stringify([...channels]));
}

export function hasGovernancePendingWork(channel: GovernanceChannel): boolean {
  return readDirty().includes(channel) || getPendingRemovals(channel).length > 0;
}

export function scheduleGovernanceSync(channel: GovernanceChannel, run: () => Promise<void>): Promise<void> {
  if (!isGovernanceSyncEnabled()) {
    return Promise.resolve();
  }

  chains[channel] = chains[channel].then(async () => {
    // Marked before the send: if the page closes mid-way, the next boot still knows this channel has work.
    setDirty(channel, true);

    try {
      await run();
      setDirty(channel, false);
    } catch (error: unknown) {
      // Never loud: the action was saved on this device and the next sync sends it.
      console.warn(`[devlife] Sincronização de governança (${channel}) adiada:`, error);
    }
  });

  return chains[channel];
}
