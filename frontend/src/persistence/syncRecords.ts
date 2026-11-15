import type { BackupFile, MasterySection, SnapshotPayload } from "./schema";
import { valueSignature } from "./signature";

// The learner's data as LOGICAL RECORDS, the unit of sync model v3 (the same split the bridge makes, see
// com.devlife.sync.SyncRecords): a lesson's progress, a lesson's dates, a concept's reviews, an exercise result,
// an XP award, a note. A record has an id ("section|key"), a value and, once it has been synchronized, a version.
//
// Pure: it reads nothing and changes nothing but what it is handed.

export type RecordSection = "progress" | "timeline" | "reviews" | "practice" | "xp" | "notes" | "mastery";

// The lesson to resume, kept as a record of its own in the progress section.
const LAST = "@last";

export interface SyncRecord {
  section: RecordSection;
  key: string;
  value: unknown;
}

export const recordId = (section: string, key: string): string => `${section}|${key}`;

export function splitId(id: string): { section: RecordSection; key: string } {
  const cut = id.indexOf("|");

  return { section: id.slice(0, cut) as RecordSection, key: id.slice(cut + 1) };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

// Every record of a snapshot, by id. Mastery is derived data and only comes when `mastery` is given.
export function explodeSnapshot(snapshot: BackupFile | null, mastery?: MasterySection): Map<string, SyncRecord> {
  const records = new Map<string, SyncRecord>();
  const put = (section: RecordSection, key: string, value: unknown) => records.set(recordId(section, key), { section, key, value });

  if (snapshot !== null) {
    for (const [key, value] of Object.entries(snapshot.progress.concepts)) {
      put("progress", key, value);
    }

    if (snapshot.progress.lastConceptId) {
      put("progress", LAST, { conceptId: snapshot.progress.lastConceptId });
    }

    for (const lesson of snapshot.timeline.lessons) {
      const dates: Record<string, string> = {};

      if (lesson.startedAt) {
        dates.startedAt = lesson.startedAt;
      }

      if (lesson.completedAt) {
        dates.completedAt = lesson.completedAt;
      }

      if (Object.keys(dates).length > 0) {
        put("timeline", lesson.conceptId, dates);
      }
    }

    const reviewKeys = new Set([...Object.keys(snapshot.reviews.schedule), ...Object.keys(snapshot.reviews.history)]);

    for (const key of reviewKeys) {
      put("reviews", key, {
        schedule: snapshot.reviews.schedule[key] ?? {
          lastReviewedAt: null,
          lastInteractionAt: null,
          reviewCount: 0,
          successfulReviews: 0,
          failedReviews: 0,
          reviewScore: 0,
        },
        history: snapshot.reviews.history[key] ?? [],
      });
    }

    for (const [key, value] of Object.entries(snapshot.practice.results)) {
      put("practice", key, value);
    }

    for (const [key, value] of Object.entries(snapshot.xp.awards)) {
      put("xp", key, value);
    }

    for (const [key, value] of Object.entries(snapshot.notes.concepts)) {
      if (typeof value === "string" && value.trim() !== "") {
        put("notes", key, value);
      }
    }
  }

  for (const [key, value] of Object.entries(mastery?.concepts ?? {})) {
    put("mastery", key, value);
  }

  return records;
}

export const signatureOf = (value: unknown): string => valueSignature(value);

// What the app itself puts in a browser that has no progress (the lessons marked "estudado" in the generated
// course, as completed, with no position and no dates). It is the baseline of the course, not something the
// learner did, so it never travels as a change.
export function isSeed(record: SyncRecord): boolean {
  if (record.section !== "progress" || record.key === LAST || !isObject(record.value)) {
    return false;
  }

  return record.value.status === "COMPLETED" && record.value.duration === 0 && record.value.currentTime === 0;
}

// The review record the app itself creates for a lesson that is only the course baseline (reviewService.seedBaseline
// stamps "now" on every lesson marked "estudado", the moment the app opens). No review was ever done and the lesson
// is still the seed: it says nothing about what the learner did, so it never travels. Without this, every new device
// sent its own 59 of them and the bridge recorded 59 conflicts between devices that had done nothing.
export function isBaselineReview(record: SyncRecord, all: ReadonlyMap<string, SyncRecord>): boolean {
  if (record.section !== "reviews" || !isObject(record.value)) {
    return false;
  }

  const { schedule, history } = record.value;

  if (!isObject(schedule) || !Array.isArray(history) || history.length > 0) {
    return false;
  }

  const untouched =
    schedule.reviewCount === 0 &&
    schedule.successfulReviews === 0 &&
    schedule.failedReviews === 0 &&
    schedule.reviewScore === 0 &&
    schedule.lastReviewedAt === null;

  if (!untouched) {
    return false;
  }

  const progress = all.get(recordId("progress", record.key));

  // No progress record at all, or one that is the seed: the lesson was never really studied here.
  return progress === undefined || isSeed(progress);
}

// A copy of the snapshot with some records replaced (value) or removed (null). Mastery is never written: it is
// recomputed from the rest.
export function withRecords(snapshot: BackupFile | null, changes: Map<string, unknown | null>, base: BackupFile): SnapshotPayload {
  const source = snapshot ?? base;
  const next: SnapshotPayload = JSON.parse(JSON.stringify(source));

  delete next.mastery;

  for (const [id, value] of changes) {
    const { section, key } = splitId(id);
    const gone = value === null || value === undefined;

    switch (section) {
      case "progress":
        if (key === LAST) {
          next.progress.lastConceptId = gone || !isObject(value) ? null : (value.conceptId as string);
        } else if (gone) {
          delete next.progress.concepts[key];
        } else {
          next.progress.concepts[key] = value as BackupFile["progress"]["concepts"][string];
        }
        break;
      case "timeline": {
        const rest = next.timeline.lessons.filter((lesson) => lesson.conceptId !== key);

        next.timeline.lessons = gone ? rest : [...rest, { conceptId: key, ...(value as object) }];
        break;
      }
      case "reviews":
        if (gone || !isObject(value)) {
          delete next.reviews.schedule[key];
          delete next.reviews.history[key];
        } else {
          next.reviews.schedule[key] = value.schedule as BackupFile["reviews"]["schedule"][string];

          const history = Array.isArray(value.history) ? (value.history as BackupFile["reviews"]["history"][string]) : [];

          if (history.length > 0) {
            next.reviews.history[key] = history;
          } else {
            delete next.reviews.history[key];
          }
        }
        break;
      case "practice":
        if (gone) {
          delete next.practice.results[key];
        } else {
          next.practice.results[key] = value as BackupFile["practice"]["results"][string];
        }
        break;
      case "xp":
        if (gone) {
          delete next.xp.awards[key];
        } else {
          next.xp.awards[key] = value as BackupFile["xp"]["awards"][string];
        }
        break;
      case "notes":
        if (gone) {
          delete next.notes.concepts[key];
        } else {
          next.notes.concepts[key] = value as string;
        }
        break;
      default:
        break;
    }
  }

  return next;
}
