import type { ConceptStatus } from "../types/Concept";
import type { ReviewHistoryEntry } from "../types/Review";
import { StorageError } from "./errors";
import type {
  LessonDates,
  MasteryRecord,
  MasterySection,
  NotesSection,
  PracticeResult,
  PracticeSection,
  ProgressRecord,
  ProgressSection,
  ReviewScheduleRecord,
  ReviewsSection,
  TimelineSection,
  XPAward,
  XPSection,
} from "./schema";

// Every record that comes from outside (a backup file, MySQL, the browser's own
// storage) is checked here, one record at a time. A record that is wrong is
// dropped and counted, so one bad entry never hides the good ones; a section
// that is not even an object is an error, because there is nothing to save.
//
// Known ids: a record about a concept or an exercise that no longer exists is
// counted as `unknown` and dropped, so a restore never writes data the app
// could not read back.

export interface Catalog {
  conceptIds?: ReadonlySet<string>;
  exerciseIds?: ReadonlySet<string>;
}

export interface Sanitized<T> {
  value: T;
  // Records that are not valid.
  invalid: number;
  // Records about a concept or an exercise the app does not have.
  unknown: number;
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCount(value: unknown): value is number {
  return isNumber(value) && value >= 0;
}

// A moment, written the way JavaScript writes it; undefined when it is not one.
export function toMoment(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const time = Date.parse(value);

  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

const STATUSES: readonly ConceptStatus[] = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "COMPLETED",
  "REVIEW_NEEDED",
];

function section(raw: unknown, name: string): Raw {
  if (!isRecord(raw)) {
    throw new StorageError(
      "INVALID_STRUCTURE",
      `A seção "${name}" não é um objeto`,
    );
  }

  return raw;
}

function map(raw: Raw, field: string, name: string): Raw {
  const value = raw[field];

  if (value === undefined) {
    return {};
  }

  if (!isRecord(value)) {
    throw new StorageError(
      "INVALID_STRUCTURE",
      `"${name}.${field}" não é um objeto`,
    );
  }

  return value;
}

// Counts what is dropped while walking a map of records.
function walk<T>(
  records: Raw,
  known: ReadonlySet<string> | undefined,
  convert: (id: string, value: unknown) => T | null,
): { kept: Record<string, T>; invalid: number; unknown: number } {
  const kept: Record<string, T> = {};
  let invalid = 0;
  let unknown = 0;

  for (const [id, value] of Object.entries(records)) {
    if (known && !known.has(id)) {
      unknown += 1;
      continue;
    }

    const record = convert(id, value);

    if (record === null) {
      invalid += 1;
    } else {
      kept[id] = record;
    }
  }

  return { kept, invalid, unknown };
}

// Progress ---------------------------------------------------------------------

function toProgressRecord(value: unknown): ProgressRecord | null {
  if (
    !isRecord(value) ||
    !isNumber(value.currentTime) ||
    !isNumber(value.duration) ||
    !isNumber(value.watchedPercent) ||
    !STATUSES.includes(value.status as ConceptStatus)
  ) {
    return null;
  }

  return {
    currentTime: value.currentTime,
    duration: value.duration,
    watchedPercent: value.watchedPercent,
    status: value.status as ConceptStatus,
  };
}

export function sanitizeProgress(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<ProgressSection> {
  const root = section(raw, "progress");
  const { kept, invalid, unknown } = walk(
    map(root, "concepts", "progress"),
    catalog.conceptIds,
    (_, value) => toProgressRecord(value),
  );
  const last = root.lastConceptId;

  return {
    value: {
      lastConceptId:
        typeof last === "string" && last in kept ? last : null,
      concepts: kept,
    },
    invalid,
    unknown,
  };
}

// Timeline -------------------------------------------------------------------------

export function sanitizeTimeline(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<TimelineSection> {
  const root = section(raw, "timeline");
  const lessons = root.lessons;

  if (lessons !== undefined && !Array.isArray(lessons)) {
    throw new StorageError(
      "INVALID_STRUCTURE",
      '"timeline.lessons" não é uma lista',
    );
  }

  const byConcept = new Map<string, LessonDates>();
  let invalid = 0;
  let unknown = 0;

  for (const item of (lessons ?? []) as unknown[]) {
    if (!isRecord(item) || typeof item.conceptId !== "string") {
      invalid += 1;
      continue;
    }

    if (catalog.conceptIds && !catalog.conceptIds.has(item.conceptId)) {
      unknown += 1;
      continue;
    }

    const startedAt = toMoment(item.startedAt);
    const completedAt = toMoment(item.completedAt);

    if (startedAt === undefined && completedAt === undefined) {
      invalid += 1;
      continue;
    }

    byConcept.set(item.conceptId, {
      conceptId: item.conceptId,
      ...(startedAt === undefined ? {} : { startedAt }),
      ...(completedAt === undefined ? {} : { completedAt }),
    });
  }

  return { value: { lessons: [...byConcept.values()] }, invalid, unknown };
}

// Reviews -------------------------------------------------------------------------------

function toReviewEntry(value: unknown): ReviewHistoryEntry | null {
  const at = isRecord(value) ? toMoment(value.at) : undefined;

  if (
    !isRecord(value) ||
    at === undefined ||
    (value.outcome !== "passed" && value.outcome !== "failed") ||
    !isCount(value.correct) ||
    !isCount(value.total) ||
    !isNumber(value.scoreBefore) ||
    !isNumber(value.scoreAfter)
  ) {
    return null;
  }

  return {
    at,
    outcome: value.outcome,
    correct: value.correct,
    total: value.total,
    scoreBefore: value.scoreBefore,
    scoreAfter: value.scoreAfter,
  };
}

function toSchedule(value: unknown): ReviewScheduleRecord | null {
  if (
    !isRecord(value) ||
    !isCount(value.reviewCount) ||
    !isCount(value.successfulReviews) ||
    !isCount(value.failedReviews) ||
    !isNumber(value.reviewScore)
  ) {
    return null;
  }

  return {
    lastReviewedAt: toMoment(value.lastReviewedAt) ?? null,
    lastInteractionAt: toMoment(value.lastInteractionAt) ?? null,
    reviewCount: value.reviewCount,
    successfulReviews: value.successfulReviews,
    failedReviews: value.failedReviews,
    reviewScore: value.reviewScore,
  };
}

export function sanitizeReviews(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<ReviewsSection> {
  const root = section(raw, "reviews");
  const scheduled = walk(
    map(root, "schedule", "reviews"),
    catalog.conceptIds,
    (_, value) => toSchedule(value),
  );
  const history: Record<string, ReviewHistoryEntry[]> = {};
  let invalid = scheduled.invalid;
  let unknown = scheduled.unknown;

  for (const [id, entries] of Object.entries(map(root, "history", "reviews"))) {
    if (catalog.conceptIds && !catalog.conceptIds.has(id)) {
      unknown += 1;
      continue;
    }

    if (!Array.isArray(entries)) {
      invalid += 1;
      continue;
    }

    const kept = entries.flatMap((entry): ReviewHistoryEntry[] => {
      const converted = toReviewEntry(entry);

      if (converted === null) {
        invalid += 1;
      }

      return converted ? [converted] : [];
    });

    if (kept.length > 0) {
      history[id] = kept.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    }
  }

  // A history without a schedule record keeps its schedule, rebuilt from it.
  const schedule = scheduled.kept;

  for (const [id, entries] of Object.entries(history)) {
    if (!(id in schedule)) {
      const last = entries[entries.length - 1];

      schedule[id] = {
        lastReviewedAt: last.at,
        lastInteractionAt: last.at,
        reviewCount: entries.length,
        successfulReviews: entries.filter((e) => e.outcome === "passed").length,
        failedReviews: entries.filter((e) => e.outcome === "failed").length,
        reviewScore: last.scoreAfter,
      };
    }
  }

  return { value: { history, schedule }, invalid, unknown };
}

// Practice ----------------------------------------------------------------------------------

function toPracticeResult(value: unknown): PracticeResult | null {
  const at = isRecord(value) ? toMoment(value.lastAttemptAt) : undefined;

  if (
    !isRecord(value) ||
    at === undefined ||
    typeof value.correct !== "boolean" ||
    !isCount(value.attempts) ||
    !isNumber(value.score) ||
    typeof value.lastAnswer !== "string"
  ) {
    return null;
  }

  return {
    ...(typeof value.conceptId === "string" ? { conceptId: value.conceptId } : {}),
    correct: value.correct,
    attempts: value.attempts,
    score: value.score,
    lastAnswer: value.lastAnswer,
    lastAttemptAt: at,
    ...(typeof value.exerciseFingerprint === "string"
      ? { exerciseFingerprint: value.exerciseFingerprint }
      : {}),
  };
}

export function sanitizePractice(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<PracticeSection> {
  const { kept, invalid, unknown } = walk(
    map(section(raw, "practice"), "results", "practice"),
    catalog.exerciseIds,
    (_, value) => toPracticeResult(value),
  );

  return { value: { results: kept }, invalid, unknown };
}

// XP ----------------------------------------------------------------------------------------------

function toAward(value: unknown): XPAward | null {
  if (!isRecord(value) || !isNumber(value.points)) {
    return null;
  }

  const awardedAt = toMoment(value.awardedAt);

  return {
    points: value.points,
    ...(typeof value.exerciseFingerprint === "string"
      ? { exerciseFingerprint: value.exerciseFingerprint }
      : {}),
    ...(awardedAt === undefined ? {} : { awardedAt }),
  };
}

export function sanitizeXP(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<XPSection> {
  const { kept, invalid, unknown } = walk(
    map(section(raw, "xp"), "awards", "xp"),
    catalog.exerciseIds,
    (_, value) => toAward(value),
  );

  return { value: { awards: kept }, invalid, unknown };
}

// Mastery -----------------------------------------------------------------------------------------------

function toMastery(value: unknown): MasteryRecord | null {
  if (
    !isRecord(value) ||
    !isCount(value.percentage) ||
    !["NOT_STARTED", "IN_PROGRESS", "MASTERED"].includes(value.status as string) ||
    typeof value.videoCompleted !== "boolean" ||
    !isCount(value.practiceCorrect) ||
    !isCount(value.practiceTotal) ||
    !isCount(value.reviewPassed) ||
    !isCount(value.reviewTotal) ||
    !isCount(value.xpEarned) ||
    !isCount(value.xpAvailable)
  ) {
    return null;
  }

  return {
    percentage: value.percentage,
    status: value.status as MasteryRecord["status"],
    videoCompleted: value.videoCompleted,
    practiceCorrect: value.practiceCorrect,
    practiceTotal: value.practiceTotal,
    reviewPassed: value.reviewPassed,
    reviewTotal: value.reviewTotal,
    xpEarned: value.xpEarned,
    xpAvailable: value.xpAvailable,
  };
}

export function sanitizeMastery(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<MasterySection> {
  const root = section(raw, "mastery");
  const { kept, invalid, unknown } = walk(
    map(root, "concepts", "mastery"),
    catalog.conceptIds,
    (_, value) => toMastery(value),
  );

  return {
    value: {
      snapshotAt: toMoment(root.snapshotAt) ?? new Date().toISOString(),
      concepts: kept,
    },
    invalid,
    unknown,
  };
}

// Notes -------------------------------------------------------------------------------------------------------

export function sanitizeNotes(
  raw: unknown,
  catalog: Catalog = {},
): Sanitized<NotesSection> {
  const { kept, invalid, unknown } = walk(
    map(section(raw, "notes"), "concepts", "notes"),
    catalog.conceptIds,
    (_, value) => (typeof value === "string" ? value : null),
  );

  return {
    value: {
      concepts: Object.fromEntries(
        Object.entries(kept).filter(([, note]) => note.trim() !== ""),
      ),
    },
    invalid,
    unknown,
  };
}
