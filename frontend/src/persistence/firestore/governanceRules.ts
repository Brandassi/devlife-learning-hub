import { StorageError } from "../errors";

// The rules of the governance records (docs/governance.md), ported from com.devlife.governance.GovernanceStore so the
// Firebase mode decides exactly as the Java bridge does. Pure: no Firebase and no clock of its own (the caller says what
// time it is), so the same code is checked by the contract tests and run inside a Firestore transaction.

export type GovernanceChannel = "inbox" | "incidents" | "audits" | "activities";

export interface ChannelSpec {
  field: string;
  keyField: string;
  momentField: string;
}

export const CHANNELS: Record<GovernanceChannel, ChannelSpec> = {
  inbox: { field: "decisions", keyField: "requestId", momentField: "decidedAt" },
  incidents: { field: "resolutions", keyField: "incidentId", momentField: "resolvedAt" },
  audits: { field: "audits", keyField: "contractId", momentField: "auditedAt" },
  activities: { field: "activities", keyField: "id", momentField: "observedAt" },
};

export const MAX_ITEMS = 100;
export const MAX_NOTES = 10;
export const MAX_NOTE_LENGTH = 500;
export const MAX_ATTEMPTS = 1000;
export const MAX_STREAK = 3660;

const MAX_FUTURE_MS = 10 * 60 * 1000;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const ISO_START = /^\d{4}-\d{2}-\d{2}T/;
const DAY = 86_400_000;
const FIRST_STREAK_DAY = Date.UTC(2020, 0, 1) / DAY;

export interface StoredRecord {
  key: string;
  moment: number;
  // What the channel keeps besides the key and the moment: status/attempts/auditorNotes, selectedOption/isCorrect/attempts, attempts.
  values: Record<string, unknown>;
}

export interface Removal {
  id: string;
  at: number | null;
}

export interface Streak {
  current: number;
  lastDay: number;
}

export interface ParsedSync {
  rows: StoredRecord[];
  removals: Removal[];
  streak: Streak | null;
}

export interface GovernanceState {
  records: Map<string, StoredRecord>;
  tombstones: Map<string, number>;
  streak: (Streak & { updatedAt: number }) | null;
}

export interface GovernancePlan {
  deletes: string[];
  sets: StoredRecord[];
  tombstones: Array<{ id: string; removedAt: number }>;
  streak: (Streak & { updatedAt: number }) | null;
}

function invalid(message: string): StorageError {
  return new StorageError("INVALID_DATA", message);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const isoOf = (moment: number): string => new Date(moment).toISOString();
export const dayOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);

function identifier(item: Record<string, unknown>, field: string): string {
  const value = item[field];

  if (typeof value !== "string" || !IDENTIFIER.test(value)) {
    throw invalid(`${field} must be 1 to 64 characters: letters, digits and . _ -`);
  }

  return value;
}

function attempts(item: Record<string, unknown>): number {
  const value = item.attempts;

  if (value === undefined || value === null) {
    return 1;
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_ATTEMPTS) {
    throw invalid(`attempts must be a whole number from 1 to ${MAX_ATTEMPTS}`);
  }

  return value;
}

// DATETIME(3) is what the bridge keeps: the milliseconds are what is compared.
function moment(item: Record<string, unknown>, field: string, nowMs: number): number {
  const value = item[field];

  if (typeof value !== "string" || !ISO_START.test(value) || Number.isNaN(Date.parse(value))) {
    throw invalid(`${field} must be an ISO 8601 moment`);
  }

  const at = Date.parse(value);

  if (at > nowMs + MAX_FUTURE_MS) {
    throw invalid(`${field} is in the future`);
  }

  return at;
}

function list(body: Record<string, unknown>, field: string): unknown[] {
  const items = body[field];

  if (items === undefined || items === null) {
    return [];
  }

  if (!Array.isArray(items)) {
    throw invalid(`${field} must be a list`);
  }

  if (items.length > MAX_ITEMS) {
    throw invalid(`at most ${MAX_ITEMS} records per sync`);
  }

  return items;
}

function removalsOf(body: Record<string, unknown>, nowMs: number): Removal[] {
  const remove = body.remove;

  if (remove === undefined || remove === null) {
    return [];
  }

  if (!Array.isArray(remove) || remove.length > MAX_ITEMS) {
    throw invalid(`remove must be a list of at most ${MAX_ITEMS} ids`);
  }

  return remove.map((entry): Removal => {
    if (typeof entry === "string" && IDENTIFIER.test(entry)) {
      return { id: entry, at: null };
    }

    if (isObject(entry)) {
      const removedAt = entry.removedAt;

      return { id: identifier(entry, "id"), at: removedAt === undefined || removedAt === null ? null : moment(entry, "removedAt", nowMs) };
    }

    throw invalid("remove must hold ids of 1 to 64 characters: letters, digits and . _ -");
  });
}

function rowOf(channel: GovernanceChannel, item: unknown, nowMs: number): StoredRecord {
  if (!isObject(item)) {
    throw invalid("a record must be an object");
  }

  const spec = CHANNELS[channel];
  const key = identifier(item, spec.keyField);
  const at = moment(item, spec.momentField, nowMs);

  switch (channel) {
    case "inbox": {
      const status = item.status;
      const notes = item.auditorNotes;

      if (status !== "APPROVED" && status !== "CHANGES_REQUESTED") {
        throw invalid("status must be APPROVED or CHANGES_REQUESTED");
      }

      if (notes !== undefined && notes !== null && !Array.isArray(notes)) {
        throw invalid("auditorNotes must be a list of texts");
      }

      const cleaned = (notes ?? []) as unknown[];

      if (cleaned.length > MAX_NOTES) {
        throw invalid(`at most ${MAX_NOTES} auditorNotes`);
      }

      for (const note of cleaned) {
        if (typeof note !== "string" || note.length > MAX_NOTE_LENGTH) {
          throw invalid(`each auditor note must be a text of at most ${MAX_NOTE_LENGTH} characters`);
        }
      }

      return { key, moment: at, values: { status, attempts: attempts(item), auditorNotes: cleaned } };
    }
    case "incidents":
      if (typeof item.isCorrect !== "boolean") {
        throw invalid("isCorrect must be true or false");
      }

      return { key, moment: at, values: { selectedOption: identifier(item, "selectedOption"), isCorrect: item.isCorrect, attempts: attempts(item) } };
    case "audits":
      return { key, moment: at, values: { attempts: attempts(item) } };
    case "activities":
      return { key, moment: at, values: {} };
  }
}

function streakOf(body: Record<string, unknown>, nowMs: number): Streak | null {
  const value = body.streak;

  if (value === undefined || value === null) {
    return null;
  }

  if (!isObject(value)) {
    throw invalid("streak must be an object {currentStreak, lastDateUtc}");
  }

  const current = value.currentStreak;

  if (typeof current !== "number" || !Number.isInteger(current) || current < 1 || current > MAX_STREAK) {
    throw invalid(`currentStreak must be a whole number from 1 to ${MAX_STREAK}`);
  }

  const text = value.lastDateUtc;
  const parsed = typeof text === "string" && /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : Number.NaN;

  if (Number.isNaN(parsed) || dayOf(parsed / DAY) !== text) {
    throw invalid("lastDateUtc must be a UTC date as YYYY-MM-DD");
  }

  const lastDay = parsed / DAY;

  // A day of slack for clocks that run ahead.
  if (lastDay > Math.floor(nowMs / DAY) + 1 || lastDay < FIRST_STREAK_DAY) {
    throw invalid("lastDateUtc is not a plausible date");
  }

  return { current, lastDay };
}

// Validates a sync exactly as the bridge does: an invalid record refuses the whole sync.
export function parseSync(channel: GovernanceChannel, body: unknown, nowMs: number): ParsedSync {
  if (!isObject(body)) {
    throw invalid(`send an object with {"${CHANNELS[channel].field}": [...], "remove": [...]}`);
  }

  const rows = list(body, CHANNELS[channel].field).map((item) => rowOf(channel, item, nowMs));
  const seen = new Set<string>();

  for (const row of rows) {
    if (seen.has(row.key)) {
      throw invalid(`the same record is sent twice: ${row.key}`);
    }

    seen.add(row.key);
  }

  return { rows, removals: removalsOf(body, nowMs), streak: channel === "incidents" ? streakOf(body, nowMs) : null };
}

// The streak after seeing a second run: the union when they overlap or touch, otherwise the one that ends later.
export function joinStreaks(stored: Streak, incoming: Streak): Streak {
  const storedStart = stored.lastDay - (stored.current - 1);
  const incomingStart = incoming.lastDay - (incoming.current - 1);
  const together = incomingStart <= stored.lastDay + 1 && storedStart <= incoming.lastDay + 1;

  if (together) {
    const start = Math.min(storedStart, incomingStart);
    const end = Math.max(stored.lastDay, incoming.lastDay);

    return { current: Math.min(end - start + 1, MAX_STREAK), lastDay: end };
  }

  return incoming.lastDay > stored.lastDay ? incoming : stored;
}

// What a sync changes, given what is stored: clearings first (they leave tombstones), then the records, then the streak.
// The state it is given is not modified; the plan says what to write and what to delete.
export function planSync(state: GovernanceState, parsed: ParsedSync, nowMs: number): GovernancePlan {
  const records = new Map(state.records);
  const tombstones = new Map(state.tombstones);
  const deletes = new Set<string>();
  const sets = new Map<string, StoredRecord>();
  const touched = new Set<string>();

  for (const removal of parsed.removals) {
    const at = removal.at ?? nowMs;
    const found = records.get(removal.id);

    // Only the copies that existed when it was cleared go: a record saved after that is a new one.
    if (found !== undefined && found.moment <= at) {
      records.delete(removal.id);
      sets.delete(removal.id);
      deletes.add(removal.id);
    }

    tombstones.set(removal.id, Math.max(tombstones.get(removal.id) ?? Number.NEGATIVE_INFINITY, at));
    touched.add(removal.id);
  }

  for (const row of parsed.rows) {
    const cleared = tombstones.get(row.key);

    // An older copy of something that was cleared is not sent back to life: the device learns it from the answer.
    if (cleared !== undefined && row.moment <= cleared) {
      continue;
    }

    const existing = records.get(row.key);

    if (existing === undefined || row.moment >= existing.moment) {
      records.set(row.key, row);
      sets.set(row.key, row);
      deletes.delete(row.key);
    }
  }

  let streak: GovernancePlan["streak"] = null;

  if (parsed.streak !== null) {
    if (state.streak === null) {
      streak = { ...parsed.streak, updatedAt: nowMs };
    } else {
      const joined = joinStreaks(state.streak, parsed.streak);

      if (joined.current !== state.streak.current || joined.lastDay !== state.streak.lastDay) {
        streak = { ...joined, updatedAt: nowMs };
      }
    }
  }

  return {
    deletes: [...deletes],
    sets: [...sets.values()],
    tombstones: [...touched].map((id) => ({ id, removedAt: tombstones.get(id) as number })),
    streak,
  };
}

// The state after a plan (what the next read returns).
export function applyPlan(state: GovernanceState, plan: GovernancePlan): GovernanceState {
  const records = new Map(state.records);
  const tombstones = new Map(state.tombstones);

  plan.deletes.forEach((key) => records.delete(key));
  plan.sets.forEach((row) => records.set(row.key, row));
  plan.tombstones.forEach((entry) => tombstones.set(entry.id, entry.removedAt));

  return { records, tombstones, streak: plan.streak ?? state.streak };
}

// The answer the bridge gives: the records as the device reads them, what was cleared and (incidents) the streak.
export function replyBody(channel: GovernanceChannel, userId: string, state: GovernanceState): Record<string, unknown> {
  const spec = CHANNELS[channel];
  const ordered = [...state.records.values()].sort((a, b) => a.moment - b.moment || a.key.localeCompare(b.key));
  const body: Record<string, unknown> = {
    userId,
    [spec.field]: ordered.map((row) => ({ [spec.keyField]: row.key, ...row.values, [spec.momentField]: isoOf(row.moment) })),
    removed: [...state.tombstones.entries()].sort((a, b) => a[1] - b[1]).map(([id, at]) => ({ id, removedAt: isoOf(at) })),
  };

  if (channel === "incidents") {
    body.streak = state.streak === null ? null : { currentStreak: state.streak.current, lastDateUtc: dayOf(state.streak.lastDay), updatedAt: isoOf(state.streak.updatedAt) };
  }

  return body;
}
