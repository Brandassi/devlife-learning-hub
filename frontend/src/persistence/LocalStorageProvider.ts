import { StorageError } from "./errors";
import type { StorageProvider } from "./StorageProvider";
import {
  sanitizeNotes,
  sanitizePractice,
  sanitizeProgress,
  sanitizeReviews,
  sanitizeTimeline,
  sanitizeXP,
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
  XPSection,
} from "./schema";

// The browser's storage: the default provider, and what the app has always
// used. This is the one place that knows the keys and the stored formats of the
// progress, practice, review and XP stores and of the notes; the stores keep
// reading and writing their own keys (they are synchronous and keep a working
// copy in memory), and everything else goes through here.
//
// The keys and versions below must match the ones in the stores.

export const LOCAL_KEYS = {
  progress: "devlife.progress.v2",
  practice: "devlife.practice.v1",
  review: "devlife.review.v1",
  xp: "devlife.xp.v1",
  notesPrefix: "notes:",
} as const;

const PROGRESS_VERSION = 2;
const PRACTICE_VERSION = 1;
const REVIEW_VERSION = 1;
const XP_VERSION = 1;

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

    if (key !== null && key.startsWith(LOCAL_KEYS.notesPrefix)) {
      keys.push(key);
    }
  }

  return keys;
}

// The dates the progress store keeps next to each lesson's record.
function storedDates(): Map<string, LessonDates> {
  const stored = readStored(LOCAL_KEYS.progress, PROGRESS_VERSION);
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

// An empty XP section removes the key: the XP store then rebuilds the awards
// from the practice results, as it does for a learner who never had any.
function composeXP(xp: XPSection): string | null {
  return Object.keys(xp.awards).length === 0
    ? null
    : JSON.stringify({ version: XP_VERSION, awards: xp.awards });
}

export class LocalStorageProvider implements StorageProvider {
  readonly name = "local";

  async loadProgress(): Promise<ProgressSection | null> {
    const stored = readStored(LOCAL_KEYS.progress, PROGRESS_VERSION);

    return stored ? sanitizeProgress(stored).value : null;
  }

  // Keeps the dates already stored next to each lesson.
  async saveProgress(progress: ProgressSection): Promise<void> {
    writeKeys({
      [LOCAL_KEYS.progress]: composeProgress(progress, storedDates()),
    });
  }

  async loadTimeline(): Promise<TimelineSection | null> {
    const dates = [...storedDates().values()];

    return readRaw(LOCAL_KEYS.progress) === null
      ? null
      : sanitizeTimeline({ lessons: dates }).value;
  }

  // Sets the dates of the lessons that have a progress record.
  async saveTimeline(timeline: TimelineSection): Promise<void> {
    const stored = readStored(LOCAL_KEYS.progress, PROGRESS_VERSION);

    if (!stored || !isRecord(stored.concepts)) {
      return;
    }

    const progress = sanitizeProgress(stored).value;
    const dates = new Map(timeline.lessons.map((lesson) => [lesson.conceptId, lesson]));

    writeKeys({ [LOCAL_KEYS.progress]: composeProgress(progress, dates) });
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

  async loadXP(): Promise<XPSection | null> {
    const stored = readStored(LOCAL_KEYS.xp, XP_VERSION);

    return stored ? sanitizeXP(stored).value : null;
  }

  async saveXP(xp: XPSection): Promise<void> {
    writeKeys({ [LOCAL_KEYS.xp]: composeXP(xp) });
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
    const [progress, timeline, reviews, practice, xp, notes] = await Promise.all([
      this.loadProgress(),
      this.loadTimeline(),
      this.loadReviews(),
      this.loadExercises(),
      this.loadXP(),
      this.loadNotes(),
    ]);
    const snapshot: BackupFile = {
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      progress: progress ?? { lastConceptId: null, concepts: {} },
      timeline: timeline ?? { lessons: [] },
      reviews: reviews ?? { history: {}, schedule: {} },
      practice: practice ?? { results: {} },
      xp: xp ?? { awards: {} },
      notes: notes ?? { concepts: {} },
      mastery: { snapshotAt: new Date().toISOString(), concepts: {} },
    };

    return isEmptySnapshot(snapshot) ? null : snapshot;
  }

  // Every key is written, or none: a failure half way puts the rest back.
  // Notes and XP missing from the snapshot are left as they are.
  async saveSnapshot(snapshot: SnapshotPayload): Promise<void> {
    const entries: Record<string, string | null> = {
      [LOCAL_KEYS.progress]: composeProgress(
        snapshot.progress,
        new Map(snapshot.timeline.lessons.map((lesson) => [lesson.conceptId, lesson])),
      ),
      [LOCAL_KEYS.review]: composeReviews(snapshot.reviews),
      [LOCAL_KEYS.practice]: composePractice(snapshot.practice),
      [LOCAL_KEYS.xp]: composeXP(snapshot.xp),
    };

    for (const key of noteKeys()) {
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
