import { StorageError } from "./errors";
import type { StorageProvider } from "./StorageProvider";
import {
  sanitizeNotes,
  sanitizePractice,
  sanitizeProgress,
  sanitizeReviews,
  sanitizeTimeline,
  toMoment,
} from "./sanitize";
import { BACKUP_VERSION } from "./schema";
import { isEmptySnapshot } from "./snapshot";
import type {
  BackupFile,
  LessonDates,
  NotesSection,
  PracticeSection,
  ProgressSection,
  ReviewsSection,
  SnapshotPayload,
  TimelineSection,
} from "./schema";

// The browser's storage: the default provider, and what the app has always
// used. This is the one place that knows the keys and the stored formats of the
// progress, practice, review stores and of the notes; the stores keep
// reading and writing their own keys (they are synchronous and keep a working
// copy in memory), and everything else goes through here.
//
// The keys and versions below must match the ones in the stores.

const LOCAL_KEYS = {
  progress: "devlife.progress.v2",
  legacyProgress: "devlife.progress.v1",
  youtubeResume: "devlife.youtubeResume.v1",
  owner: "devlife.owner.v1",
  celebratedV1: "devlife.course_celebrated.v1",
  celebratedV2Prefix: "devlife.course_celebrated.v2:",
  practice: "devlife.practice.v1",
  review: "devlife.review.v1",
  notesPrefix: "notes:",
} as const;

const DEFAULT_COURSE_ID = "java-se-completo";
const DEFAULT_COURSE_SUFFIX = `:${encodeURIComponent(DEFAULT_COURSE_ID)}`;

const PROGRESS_VERSION = 2;
const PRACTICE_VERSION = 1;
const REVIEW_VERSION = 1;

type Raw = Record<string, unknown>;

function storage(): Storage {
  try {
    return window.localStorage;
  } catch (error) {
    throw new StorageError(
      "LOCAL_STORAGE_UNAVAILABLE",
      "O armazenamento do navegador não está disponível",
      error instanceof Error ? error.message : undefined,
    );
  }
}

function readRaw(key: string): string | null {
  try {
    return storage().getItem(key);
  } catch (error) {
    if (error instanceof StorageError) {
      throw error;
    }

    return null;
  }
}

// The stored object of a key, or null when it is absent, not JSON, or of
// another version (the stores treat all of those as "nothing saved").
function readStored(key: string, version: number): Raw | null {
  const raw = readRaw(key);

  if (raw === null) {
    return null;
  }

  try {
    const value: unknown = JSON.parse(raw);

    return typeof value === "object" &&
      value !== null &&
      (value as Raw).version === version
      ? (value as Raw)
      : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Writes several keys as one: if any write fails, the keys written so far go
// back to what they were. null removes a key.
function writeKeys(entries: Record<string, string | null>): void {
  const store = storage();
  const previous = new Map<string, string | null>();

  for (const key of Object.keys(entries)) {
    previous.set(key, store.getItem(key));
  }

  try {
    for (const [key, value] of Object.entries(entries)) {
      if (value === null) {
        store.removeItem(key);
      } else {
        store.setItem(key, value);
      }
    }
  } catch (error) {
    for (const [key, value] of previous) {
      try {
        if (value === null) {
          store.removeItem(key);
        } else {
          store.setItem(key, value);
        }
      } catch {
        // Nothing more can be done: the failure below is the one reported.
      }
    }

    const quota =
      error instanceof DOMException &&
      (error.name === "QuotaExceededError" || error.code === 22);

    throw new StorageError(
      quota ? "QUOTA_EXCEEDED" : "LOCAL_STORAGE_UNAVAILABLE",
      quota
        ? "O navegador não tem mais espaço para guardar os dados"
        : "Não foi possível gravar no armazenamento do navegador",
      error instanceof Error ? error.message : undefined,
    );
  }
}

function noteKeys(): string[] {
  const store = storage();
  const keys: string[] = [];

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);

    if (
      key !== null &&
      key.startsWith(LOCAL_KEYS.notesPrefix) &&
      !key.startsWith(`${LOCAL_KEYS.notesPrefix}draft:`)
    ) {
      keys.push(key);
    }
  }

  return keys;
}

function draftNoteKeys(): string[] {
  const store = storage();
  const keys: string[] = [];

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key !== null && key.startsWith(`${LOCAL_KEYS.notesPrefix}draft:`)) {
      keys.push(key);
    }
  }

  return keys;
}

function scopedDefaultProgressKeys(): string[] {
  const store = storage();
  const prefix = `${LOCAL_KEYS.progress}:`;
  const keys: string[] = [];

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key !== null && key.startsWith(prefix) && key.endsWith(DEFAULT_COURSE_SUFFIX)) {
      keys.push(key);
    }
  }

  return keys;
}

function activeOwnerScopedProgressKey(): string | null {
  const owner = readRaw(LOCAL_KEYS.owner)?.trim();
  if (!owner) {
    return null;
  }
  return `${LOCAL_KEYS.progress}:${encodeURIComponent(owner)}${DEFAULT_COURSE_SUFFIX}`;
}

function readEffectiveProgressRaw(): string | null {
  const ownerScopedKey = activeOwnerScopedProgressKey();
  if (ownerScopedKey !== null) {
    const scopedRaw = readRaw(ownerScopedKey);
    if (scopedRaw !== null) {
      return scopedRaw;
    }
  }

  const unscopedRaw = readRaw(LOCAL_KEYS.progress);
  if (unscopedRaw !== null) {
    return unscopedRaw;
  }

  const existingScoped = scopedDefaultProgressKeys();
  return existingScoped.length === 1 ? readRaw(existingScoped[0]) : null;
}

function readEffectiveProgressStored(): Raw | null {
  const ownerScopedKey = activeOwnerScopedProgressKey();
  if (ownerScopedKey !== null) {
    const scoped = readStored(ownerScopedKey, PROGRESS_VERSION);
    if (scoped !== null) {
      return scoped;
    }
  }

  const unscoped = readStored(LOCAL_KEYS.progress, PROGRESS_VERSION);
  if (unscoped !== null) {
    return unscoped;
  }

  const existingScoped = scopedDefaultProgressKeys();
  return existingScoped.length === 1 ? readStored(existingScoped[0], PROGRESS_VERSION) : null;
}

function buildProgressWriteEntries(composed: string): Record<string, string | null> {
  const entries: Record<string, string | null> = {
    [LOCAL_KEYS.progress]: composed,
    [LOCAL_KEYS.legacyProgress]: null,
  };
  const ownerScopedKey = activeOwnerScopedProgressKey();
  const existingScoped = scopedDefaultProgressKeys();
  if (ownerScopedKey !== null) {
    for (const key of existingScoped) {
      entries[key] = key === ownerScopedKey ? composed : null;
    }
    entries[ownerScopedKey] = composed;
  } else if (existingScoped.length === 1) {
    entries[existingScoped[0]] = composed;
  } else {
    for (const key of existingScoped) {
      entries[key] = null;
    }
  }
  return entries;
}

function derivedDefaultCourseKeysToClear(): string[] {
  const store = storage();
  const keys: string[] = [LOCAL_KEYS.youtubeResume, LOCAL_KEYS.celebratedV1];
  const youtubePrefix = `${LOCAL_KEYS.youtubeResume}:`;

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key === null) continue;
    if (key.startsWith(youtubePrefix) && key.endsWith(DEFAULT_COURSE_SUFFIX)) {
      keys.push(key);
    } else if (
      key.startsWith(LOCAL_KEYS.celebratedV2Prefix) &&
      decodeURIComponent(key.slice(LOCAL_KEYS.celebratedV2Prefix.length)).endsWith(
        `\u0000${DEFAULT_COURSE_ID}`,
      )
    ) {
      keys.push(key);
    }
  }

  return keys;
}

// The dates the progress store keeps next to each lesson's record.
function storedDates(): Map<string, LessonDates> {
  const stored = readEffectiveProgressStored();
  const dates = new Map<string, LessonDates>();

  if (stored && isRecord(stored.concepts)) {
    for (const [conceptId, record] of Object.entries(stored.concepts)) {
      if (isRecord(record)) {
        const startedAt = toMoment(record.startedAt);
        const completedAt = toMoment(record.completedAt);

        if (startedAt !== undefined || completedAt !== undefined) {
          dates.set(conceptId, {
            conceptId,
            ...(startedAt === undefined ? {} : { startedAt }),
            ...(completedAt === undefined ? {} : { completedAt }),
          });
        }
      }
    }
  }

  return dates;
}

// The progress store's value: the progress of each lesson with its dates.
function composeProgress(
  progress: ProgressSection,
  dates: ReadonlyMap<string, LessonDates>,
): string {
  const concepts = Object.fromEntries(
    Object.entries(progress.concepts).map(([id, record]) => {
      const lesson = dates.get(id);

      return [
        id,
        {
          ...record,
          ...(lesson?.startedAt === undefined ? {} : { startedAt: lesson.startedAt }),
          ...(lesson?.completedAt === undefined ? {} : { completedAt: lesson.completedAt }),
        },
      ];
    }),
  );

  return JSON.stringify({
    version: PROGRESS_VERSION,
    concepts,
    lastConceptId: progress.lastConceptId,
    updatedAt: new Date().toISOString(),
  });
}

function composeReviews(reviews: ReviewsSection): string {
  const records = Object.fromEntries(
    Object.entries(reviews.schedule).map(([id, schedule]) => [
      id,
      { ...schedule, history: reviews.history[id] ?? [] },
    ]),
  );

  return JSON.stringify({ version: REVIEW_VERSION, records });
}

function composePractice(practice: PracticeSection): string {
  const results = Object.fromEntries(
    Object.entries(practice.results).map(([id, result]) => {
      // The concept is for readers of the database, not part of the store.
      const { conceptId: _conceptId, ...stored } = result;

      void _conceptId;

      return [id, stored];
    }),
  );

  return JSON.stringify({ version: PRACTICE_VERSION, results });
}

export class LocalStorageProvider implements StorageProvider {
  readonly name = "local";

  async loadProgress(): Promise<ProgressSection | null> {
    const stored = readEffectiveProgressStored();

    return stored ? sanitizeProgress(stored).value : null;
  }

  // Keeps the dates already stored next to each lesson.
  async saveProgress(progress: ProgressSection): Promise<void> {
    writeKeys(buildProgressWriteEntries(composeProgress(progress, storedDates())));
  }

  async loadTimeline(): Promise<TimelineSection | null> {
    const dates = [...storedDates().values()];

    return readEffectiveProgressRaw() === null
      ? null
      : sanitizeTimeline({ lessons: dates }).value;
  }

  // Sets the dates of the lessons that have a progress record.
  async saveTimeline(timeline: TimelineSection): Promise<void> {
    const stored = readEffectiveProgressStored();

    if (!stored || !isRecord(stored.concepts)) {
      return;
    }

    const progress = sanitizeProgress(stored).value;
    const dates = new Map(timeline.lessons.map((lesson) => [lesson.conceptId, lesson]));

    writeKeys(buildProgressWriteEntries(composeProgress(progress, dates)));
  }

  async loadReviews(): Promise<ReviewsSection | null> {
    const stored = readStored(LOCAL_KEYS.review, REVIEW_VERSION);

    if (!stored || !isRecord(stored.records)) {
      return null;
    }

    const history: Raw = {};
    const schedule: Raw = {};

    for (const [id, record] of Object.entries(stored.records)) {
      if (isRecord(record)) {
        const { history: entries, ...rest } = record;

        schedule[id] = rest;
        history[id] = entries;
      }
    }

    return sanitizeReviews({ history, schedule }).value;
  }

  async saveReviews(reviews: ReviewsSection): Promise<void> {
    writeKeys({ [LOCAL_KEYS.review]: composeReviews(reviews) });
  }

  async loadExercises(): Promise<PracticeSection | null> {
    const stored = readStored(LOCAL_KEYS.practice, PRACTICE_VERSION);

    return stored ? sanitizePractice(stored).value : null;
  }

  async saveExercises(practice: PracticeSection): Promise<void> {
    writeKeys({ [LOCAL_KEYS.practice]: composePractice(practice) });
  }

  // Mastery is derived data: the browser does not keep it.
  async loadMastery(): Promise<null> {
    return null;
  }

  async saveMastery(): Promise<void> {
    // Derived from progress, practice and review: nothing to save.
  }

  async loadNotes(): Promise<NotesSection | null> {
    const keys = noteKeys();

    if (keys.length === 0) {
      return null;
    }

    const concepts: Record<string, string> = {};

    for (const key of keys) {
      concepts[key.slice(LOCAL_KEYS.notesPrefix.length)] = readRaw(key) ?? "";
    }

    return sanitizeNotes({ concepts }).value;
  }

  // Replaces every note: the ones not in the section are removed.
  async saveNotes(notes: NotesSection): Promise<void> {
    const entries: Record<string, string | null> = {};

    for (const key of noteKeys()) {
      entries[key] = null;
    }

    for (const [id, note] of Object.entries(notes.concepts)) {
      entries[LOCAL_KEYS.notesPrefix + id] = note;
    }

    writeKeys(entries);
  }

  // What is stored, section by section. Mastery is not stored, so it comes
  // back empty; the backup service computes it.
  async loadSnapshot(): Promise<BackupFile | null> {
    const [progress, timeline, reviews, practice, notes] = await Promise.all([
      this.loadProgress(),
      this.loadTimeline(),
      this.loadReviews(),
      this.loadExercises(),
      this.loadNotes(),
    ]);
    const snapshot: BackupFile = {
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      progress: progress ?? { lastConceptId: null, concepts: {} },
      timeline: timeline ?? { lessons: [] },
      reviews: reviews ?? { history: {}, schedule: {} },
      practice: practice ?? { results: {} },
      notes: notes ?? { concepts: {} },
      mastery: { snapshotAt: new Date().toISOString(), concepts: {} },
    };

    return isEmptySnapshot(snapshot) ? null : snapshot;
  }

  // Every key is written, or none: a failure half way puts the rest back.
  // Notes missing from the snapshot are left as they are.
  async saveSnapshot(snapshot: SnapshotPayload): Promise<void> {
    const composedProgress = composeProgress(
      snapshot.progress,
      new Map(snapshot.timeline.lessons.map((lesson) => [lesson.conceptId, lesson])),
    );
    const entries: Record<string, string | null> = {
      ...buildProgressWriteEntries(composedProgress),
      [LOCAL_KEYS.review]: composeReviews(snapshot.reviews),
      [LOCAL_KEYS.practice]: composePractice(snapshot.practice),
    };

    for (const key of derivedDefaultCourseKeysToClear()) {
      entries[key] = null;
    }

    for (const key of noteKeys()) {
      entries[key] = null;
    }

    for (const key of draftNoteKeys()) {
      entries[key] = null;
    }

    for (const [id, note] of Object.entries(snapshot.notes.concepts)) {
      entries[LOCAL_KEYS.notesPrefix + id] = note;
    }

    writeKeys(entries);
  }

  async health() {
    try {
      storage().getItem(LOCAL_KEYS.progress);

      return { status: "ok" as const, provider: this.name };
    } catch (error) {
      const failure =
        error instanceof StorageError
          ? error
          : new StorageError("LOCAL_STORAGE_UNAVAILABLE", "Armazenamento indisponível");

      return {
        status: "error" as const,
        provider: this.name,
        error: { code: failure.code, message: failure.message },
      };
    }
  }
}
