import { collection, doc, getDoc, getDocs, query, runTransaction, where } from "firebase/firestore";
import type { GovernanceChannel as Channel, GovernanceReply, GovernanceTransport, PendingRemoval } from "../../services/governanceSync";
import { getFirebase } from "../../platform/firebase/firebaseApp";
import { StorageError } from "../errors";
import { toSyncError } from "./firestoreSyncClient";
import {
  CHANNELS,
  dayOf,
  isoOf,
  parseSync,
  planSync,
  replyBody,
  type GovernanceState,
  type StoredRecord,
} from "./governanceRules";

// The governance records (the homologation inbox, the OpenAPI audits, the observed activities and the War Room
// incidents) on Cloud Firestore, with the rules of the Java bridge (governanceRules.ts, docs/governance.md):
//
//   users/{uid}/govRecords/{channel}__{key}      one record: channel, key, moment (ISO, ms) and what the channel keeps
//   users/{uid}/govTombstones/{channel}__{key}   what was cleared on purpose, and when
//   users/{uid}/govMeta/streak                   the daily streak of the War Room
//
// A sync is one transaction that reads the records it touches, decides with the pure rules and writes the difference;
// the answer is the learner's records as they are afterwards. firestore.rules repeats the shape checks and refuses to
// replace a record with an older one, so a stale device cannot overwrite a newer decision even by mistake.

const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const docId = (channel: Channel, key: string): string => `${channel}__${key}`;

function owner(): string {
  const id = getFirebase().auth.currentUser?.uid;

  if (!id) {
    throw new StorageError("UNAUTHENTICATED", "Ninguém entrou: os registros de governança ficam neste navegador");
  }

  return id;
}

function recordOf(data: Record<string, unknown>): StoredRecord | null {
  const { key, moment, ...rest } = data;
  const values = { ...rest };

  delete values.channel;
  if (typeof key !== "string" || typeof moment !== "string" || !ISO_MS.test(moment)) {
    return null;
  }

  return { key, moment: Date.parse(moment), values };
}

function toDocument(channel: Channel, row: StoredRecord): Record<string, unknown> {
  return { channel, key: row.key, moment: isoOf(row.moment), ...row.values };
}

async function readState(channel: Channel, uid: string): Promise<GovernanceState> {
  const { db } = getFirebase();
  const base = ["users", uid] as const;
  const [records, tombstones] = await Promise.all([
    getDocs(query(collection(db, ...base, "govRecords"), where("channel", "==", channel))),
    getDocs(query(collection(db, ...base, "govTombstones"), where("channel", "==", channel))),
  ]);
  const state: GovernanceState = { records: new Map(), tombstones: new Map(), streak: null };

  for (const item of records.docs) {
    const row = recordOf(item.data());

    if (row !== null) state.records.set(row.key, row);
  }

  for (const item of tombstones.docs) {
    const data = item.data();

    if (typeof data.key === "string" && typeof data.removedAt === "string") state.tombstones.set(data.key, Date.parse(data.removedAt));
  }

  if (channel === "incidents") {
    const streak = (await getDoc(doc(db, ...base, "govMeta", "streak"))).data();

    if (streak && typeof streak.currentStreak === "number" && typeof streak.lastDateUtc === "string") {
      state.streak = { current: streak.currentStreak, lastDay: Date.parse(`${streak.lastDateUtc}T00:00:00Z`) / 86_400_000, updatedAt: Date.parse(String(streak.updatedAt)) || 0 };
    }
  }

  return state;
}

function reply(channel: Channel, uid: string, state: GovernanceState): GovernanceReply {
  const body = replyBody(channel, uid, state);

  return {
    records: body[CHANNELS[channel].field] as unknown[],
    removed: body.removed as PendingRemoval[],
    payload: body,
  };
}

export const firestoreGovernanceTransport: GovernanceTransport = {
  async push(channel, records, removed, extra) {
    const uid = owner();
    const { db } = getFirebase();
    const now = Date.now();
    const parsed = parseSync(channel, { [CHANNELS[channel].field]: records, remove: removed, ...extra }, now);
    const keys = [...new Set([...parsed.rows.map((row) => row.key), ...parsed.removals.map((removal) => removal.id)])];
    const base = ["users", uid] as const;

    try {
      await runTransaction(db, async (tx) => {
        // Every read first: a Firestore transaction cannot read after it has written.
        const state: GovernanceState = { records: new Map(), tombstones: new Map(), streak: null };
        const found = await Promise.all(keys.map(async (key) => ({
          key,
          record: (await tx.get(doc(db, ...base, "govRecords", docId(channel, key)))).data(),
          tombstone: (await tx.get(doc(db, ...base, "govTombstones", docId(channel, key)))).data(),
        })));
        const streakData = parsed.streak === null ? undefined : (await tx.get(doc(db, ...base, "govMeta", "streak"))).data();

        for (const { key, record, tombstone } of found) {
          const row = record === undefined ? null : recordOf(record);

          if (row !== null) state.records.set(key, row);

          if (tombstone !== undefined && typeof tombstone.removedAt === "string") state.tombstones.set(key, Date.parse(tombstone.removedAt));
        }

        if (streakData && typeof streakData.currentStreak === "number" && typeof streakData.lastDateUtc === "string") {
          state.streak = { current: streakData.currentStreak, lastDay: Date.parse(`${streakData.lastDateUtc}T00:00:00Z`) / 86_400_000, updatedAt: Date.parse(String(streakData.updatedAt)) || 0 };
        }

        const plan = planSync(state, parsed, now);

        for (const key of plan.deletes) tx.delete(doc(db, ...base, "govRecords", docId(channel, key)));

        for (const row of plan.sets) tx.set(doc(db, ...base, "govRecords", docId(channel, row.key)), toDocument(channel, row));

        for (const entry of plan.tombstones) {
          tx.set(doc(db, ...base, "govTombstones", docId(channel, entry.id)), { channel, key: entry.id, removedAt: isoOf(entry.removedAt) });
        }

        if (plan.streak !== null) {
          tx.set(doc(db, ...base, "govMeta", "streak"), { currentStreak: plan.streak.current, lastDateUtc: dayOf(plan.streak.lastDay), updatedAt: isoOf(plan.streak.updatedAt) });
        }
      });

      // The answer is the learner's records as they are afterwards.
      return reply(channel, uid, await readState(channel, uid));
    } catch (error) {
      throw toSyncError(error);
    }
  },

  async pull(channel, userId) {
    try {
      return reply(channel, userId, await readState(channel, userId));
    } catch (error) {
      throw toSyncError(error);
    }
  },
};
