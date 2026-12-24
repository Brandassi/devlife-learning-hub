// What happens when a device sends a change to a record: a pure port of com.devlife.sync.MergeRules, so the Firebase
// mode settles two devices exactly the way the Java bridge does. No database and no clock: every rule can be tested alone.
//
// A change is CONCURRENT when the device based it on a version other than the one the store holds: somebody else
// changed the same logical record in the meantime. Only then are the rules of the section applied, and only then can
// there be a conflict. A change based on the current version (a normal, sequential edit) is just applied, and a change
// to a different record never meets another device's at all.
//
//   progress   highest progress wins (field by field: watched percent, then status)
//   timeline   append-only: the earliest date of each event is kept
//   reviews    newest review wins; the history is the union of both
//   practice   newest attempt wins; attempts is the larger count
//   notes      manual: the store keeps its text and the conflict waits for the person
//   mastery    derived data: the last writer wins

import { coveredPercent, coveredSeconds, coverageReached, normalizeIntervals, parseTrackedVideo, unionOf } from "../../services/videoCoverage";

export type MergeRule = "NONE" | "HIGHEST_PROGRESS_WINS" | "APPEND_ONLY" | "NEWEST_REVIEW_WINS" | "NEWEST_ATTEMPT_WINS" | "MANUAL" | "LAST_WRITER_WINS";

export interface Decision {
  // What the record becomes (null = deleted).
  value: unknown;
  // Whether the stored record changes.
  changed: boolean;
  // The same record was changed from the same base on two devices and the values differ.
  conflict: boolean;
  // The person has to decide (the store kept its value).
  manual: boolean;
  rule: MergeRule;
}

// The base version of a change that does not know one: when the record exists it counts as concurrent.
export const UNKNOWN_BASE = -1;
// The base version of an explicit replacement (a restore): applied as it is.
export const REPLACE = -2;
// The record that says which lesson to resume.
export const LAST = "@last";

const RANK: Record<string, number> = { NOT_STARTED: 0, IN_PROGRESS: 1, REVIEW_NEEDED: 2, COMPLETED: 3 };

type Json = unknown;
type Obj = Record<string, Json>;

const isObject = (value: Json): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
const isNone = (value: Json): boolean => value === null || value === undefined;
const asObject = (value: Json): Obj => (isObject(value) ? value : {});
const text = (value: Json): string => (typeof value === "string" ? value : "");
const num = (value: Json): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

// Numbers are compared by value (10 and 10.0 are the same number); everything else structurally.
export function same(a: Json, b: Json): boolean {
  if (isNone(a) || isNone(b)) {
    return isNone(a) && isNone(b);
  }

  if (typeof a === "number" && typeof b === "number") {
    return a === b;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => same(item, b[index]));
  }

  if (isObject(a) && isObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

    return [...keys].every((key) => same(a[key], b[key]));
  }

  return a === b;
}

const keep = (current: Json): Decision => ({ value: current ?? null, changed: false, conflict: false, manual: false, rule: "NONE" });
const manual = (current: Json): Decision => ({ value: current ?? null, changed: false, conflict: true, manual: true, rule: "MANUAL" });
const result = (current: Json, value: Json, conflict: boolean, rule: MergeRule): Decision => ({
  value,
  changed: !same(current, value),
  conflict,
  manual: false,
  rule,
});

// current: the live value, or null (absent or deleted). exists: a row exists (it may be a tombstone).
export function decide(section: string, key: string, current: Json, exists: boolean, currentVersion: number, baseVersion: number, incoming: Json): Decision {
  const deleting = isNone(incoming);
  const concurrent = exists && baseVersion !== REPLACE && baseVersion !== currentVersion;
  const live = isNone(current) ? null : current;

  // Only notes are ever deleted by a device, and an explicit replacement may delete anything.
  if (deleting && section !== "notes" && baseVersion !== REPLACE) {
    return keep(live);
  }

  if (deleting) {
    if (live === null) {
      return keep(null);
    }

    return concurrent && section === "notes" ? manual(live) : { value: null, changed: true, conflict: false, manual: false, rule: "NONE" };
  }

  // A note deleted on one device and edited on another from the same base: the person decides; the store keeps the
  // deletion and the edited text stays in the conflict record.
  if (live === null && concurrent && section === "notes") {
    return manual(null);
  }

  if (live === null || baseVersion === REPLACE) {
    return result(live, incoming, false, "NONE");
  }

  switch (section) {
    case "progress":
      if (key === LAST) {
        return result(live, incoming, false, "LAST_WRITER_WINS");
      }

      return concurrent ? result(live, progress(live, incoming), !same(live, incoming), "HIGHEST_PROGRESS_WINS") : result(live, incoming, false, "NONE");
    case "timeline":
      return result(live, timeline(live, incoming), false, "APPEND_ONLY");
    case "reviews":
      return result(live, review(live, incoming, concurrent), concurrent && !same(live, incoming), "NEWEST_REVIEW_WINS");
    case "practice":
      return concurrent ? result(live, practice(live, incoming), !same(live, incoming), "NEWEST_ATTEMPT_WINS") : result(live, incoming, false, "NONE");
    case "notes":
      return concurrent ? (same(live, incoming) ? keep(live) : manual(live)) : result(live, incoming, false, "NONE");
    default:
      return result(live, incoming, false, "LAST_WRITER_WINS");
  }
}

// progress -------------------------------------------------------------------------------------

const rank = (record: Json): number => RANK[text(asObject(record).status)] ?? 0;

export function progress(current: Json, incoming: Json): Json {
  const currentPercent = num(asObject(current).watchedPercent);
  const incomingPercent = num(asObject(incoming).watchedPercent);
  const incomingLeads = incomingPercent > currentPercent || (incomingPercent === currentPercent && rank(incoming) > rank(current));
  const merged: Obj = { ...asObject(incomingLeads ? incoming : current) };

  // The position and the duration come from the record that is furthest along; the status is the highest.
  merged.status = asObject(rank(incoming) > rank(current) ? incoming : current).status;

  return withJoinedCoverage(merged, current, incoming);
}

// Two devices watched the SAME video: what each one watched counts, so the stretches are joined (and the percent and
// the status follow the joined coverage, decided on the exact figures). Another video is never joined with this one.
function withJoinedCoverage(merged: Obj, current: Json, incoming: Json): Obj {
  const a = parseTrackedVideo(asObject(current).video);
  const b = parseTrackedVideo(asObject(incoming).video);

  if (a === undefined || b === undefined || a.id !== b.id) {
    return merged;
  }

  const duration = num(merged.duration);
  const coverage = normalizeIntervals(unionOf(a.coverage, b.coverage), duration > 0 ? duration : undefined);
  const covered = coveredSeconds(coverage);
  const next: Obj = { ...merged, video: { source: "youtube", id: a.id, coverage } };

  if (duration > 0 && coverageReached(covered, duration)) {
    next.watchedPercent = 100;
    next.status = "COMPLETED";
  } else if (duration > 0) {
    next.watchedPercent = Math.max(num(merged.watchedPercent), coveredPercent(covered, duration));
  }

  return next;
}

// timeline -------------------------------------------------------------------------------------

export function timeline(current: Json, incoming: Json): Json {
  const merged: Obj = {};

  for (const field of ["startedAt", "completedAt"]) {
    const a = typeof asObject(current)[field] === "string" ? (asObject(current)[field] as string) : null;
    const b = typeof asObject(incoming)[field] === "string" ? (asObject(incoming)[field] as string) : null;
    const earliest = a === null ? b : b === null ? a : a <= b ? a : b;

    if (earliest !== null) {
      merged[field] = earliest;
    }
  }

  return merged;
}

// reviews --------------------------------------------------------------------------------------

const compare = (a: Json, b: Json): number => {
  const left = text(a);
  const right = text(b);

  return left < right ? -1 : left > right ? 1 : 0;
};

// Is `a` strictly newer than `b`: the later review, then more reviews, then the later interaction.
function newer(a: Json, b: Json): boolean {
  const left = asObject(a);
  const right = asObject(b);
  const order = [compare(left.lastReviewedAt, right.lastReviewedAt), Math.sign(num(left.reviewCount) - num(right.reviewCount)), compare(left.lastInteractionAt, right.lastInteractionAt)];

  return (order.find((value) => value !== 0) ?? 0) > 0;
}

export function review(current: Json, incoming: Json, concurrent: boolean): Json {
  const a = asObject(current);
  const b = asObject(incoming);
  const schedule = !concurrent || newer(b.schedule, a.schedule) ? b.schedule : a.schedule;
  const history = new Map<string, Json>();

  for (const list of [a.history, b.history]) {
    for (const item of Array.isArray(list) ? list : []) {
      const id = `${text(asObject(item).at)}|${text(asObject(item).outcome)}`;

      if (!history.has(id)) {
        history.set(id, item);
      }
    }
  }

  // The union, in the order of its keys (the same order the bridge keeps).
  const entries = [...history.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([, item]) => item);

  return { schedule, history: entries };
}

// practice -------------------------------------------------------------------------------------

export function practice(current: Json, incoming: Json): Json {
  const a = asObject(current);
  const b = asObject(incoming);
  const merged: Obj = { ...(compare(b.lastAttemptAt, a.lastAttemptAt) > 0 ? b : a) };

  merged.attempts = Math.max(num(a.attempts), num(b.attempts));

  return merged;
}
