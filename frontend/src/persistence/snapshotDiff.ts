import type { BackupFile } from "./schema";

// What separates two copies of the learner's data, counted in records. It is
// how the app says "12 records" for a sync and "5 changes pending": the same
// definition of a record everywhere. Pure: it reads nothing and changes nothing.
//
// A record is one entry of a stored section: a lesson's progress, a lesson date,
// a concept's review schedule or review history, an exercise result, an XP
// award, a note. What is derived (mastery) or only one side carries (the concept
// an exercise result is filed under) is not compared, like the signature.

export type DiffSection = "progress" | "timeline" | "reviews" | "practice" | "xp" | "notes";

export interface SnapshotDiff {
  // In the source and not in the target; in both but different; only in the target.
  added: number;
  changed: number;
  removed: number;
  total: number;
  bySection: Record<DiffSection, number>;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stable).join(",")}]`;
  }

  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value) ?? "null";
}

type Records = Map<string, string>;

// The records of each section, by key, as comparable text.
function recordsOf(snapshot: BackupFile | null): Record<DiffSection, Records> {
  const sections: Record<DiffSection, Records> = {
    progress: new Map(),
    timeline: new Map(),
    reviews: new Map(),
    practice: new Map(),
    xp: new Map(),
    notes: new Map(),
  };

  if (snapshot === null) {
    return sections;
  }

  for (const [id, record] of Object.entries(snapshot.progress.concepts)) {
    sections.progress.set(id, stable(record));
  }

  if (snapshot.progress.lastConceptId !== null && Object.keys(snapshot.progress.concepts).length > 0) {
    sections.progress.set("<last>", stable(snapshot.progress.lastConceptId));
  }

  for (const lesson of snapshot.timeline.lessons) {
    sections.timeline.set(lesson.conceptId, stable(lesson));
  }

  for (const [id, record] of Object.entries(snapshot.reviews.schedule)) {
    sections.reviews.set(`schedule:${id}`, stable(record));
  }

  for (const [id, entries] of Object.entries(snapshot.reviews.history)) {
    sections.reviews.set(`history:${id}`, stable(entries));
  }

  for (const [id, result] of Object.entries(snapshot.practice.results)) {
    const { conceptId: _conceptId, ...rest } = result;

    void _conceptId;
    sections.practice.set(id, stable(rest));
  }

  for (const [id, award] of Object.entries(snapshot.xp.awards)) {
    sections.xp.set(id, stable(award));
  }

  for (const [id, note] of Object.entries(snapshot.notes.concepts)) {
    sections.notes.set(id, stable(note));
  }

  return sections;
}

const SECTIONS: readonly DiffSection[] = ["progress", "timeline", "reviews", "practice", "xp", "notes"];

// How many records of the source the target lacks or holds differently, and
// how many only the target holds: what it takes to make the target equal to the
// source.
export function diffSnapshots(source: BackupFile | null, target: BackupFile | null): SnapshotDiff {
  const from = recordsOf(source);
  const to = recordsOf(target);
  const diff: SnapshotDiff = {
    added: 0,
    changed: 0,
    removed: 0,
    total: 0,
    bySection: { progress: 0, timeline: 0, reviews: 0, practice: 0, xp: 0, notes: 0 },
  };

  for (const section of SECTIONS) {
    let count = 0;

    for (const [key, value] of from[section]) {
      const other = to[section].get(key);

      if (other === undefined) {
        diff.added += 1;
        count += 1;
      } else if (other !== value) {
        diff.changed += 1;
        count += 1;
      }
    }

    for (const key of to[section].keys()) {
      if (!from[section].has(key)) {
        diff.removed += 1;
        count += 1;
      }
    }

    diff.bySection[section] = count;
  }

  diff.total = diff.added + diff.changed + diff.removed;

  return diff;
}

// How many records a snapshot holds.
export function countRecords(snapshot: BackupFile | null): number {
  const records = recordsOf(snapshot);

  return SECTIONS.reduce((total, section) => total + records[section].size, 0);
}
