import { StorageError } from "./errors";
import {
  sanitizeMastery,
  sanitizeNotes,
  sanitizePractice,
  sanitizeProgress,
  sanitizeReviews,
  sanitizeTimeline,
  toMoment,
} from "./sanitize";
import type { Catalog } from "./sanitize";
import { BACKUP_VERSION } from "./schema";
import type { BackupFile, BackupSummary } from "./schema";

// Reads a backup file and decides whether it can be restored. Nothing here
// touches a storage: it either returns a clean, summarised backup or throws a
// StorageError that says what is wrong with the file.

const REQUIRED_SECTIONS = [
  "progress",
  "reviews",
  "practice",
  "mastery",
  "timeline",
] as const;

const OPTIONAL_SECTIONS = ["notes"] as const;

const MAX_BACKUP_BYTES = 16 * 1024 * 1024;

// Records that were left out of the restore, by section.
interface DroppedRecords {
  section: string;
  invalid: number;
  unknown: number;
}

export interface ParsedBackup {
  backup: BackupFile;
  summary: BackupSummary;
  dropped: DroppedRecords[];
  // Optional sections the file does not have.
  missingOptional: string[];
}

export function formatBackupSummary(summary: BackupSummary): string {
  const lessonsLabel =
    summary.conceptsCompleted === 1
      ? "1 aula concluída"
      : `${summary.conceptsCompleted} aulas concluídas`;
  const reviewsLabel =
    summary.reviewRecords === 1 ? "1 revisão" : `${summary.reviewRecords} revisões`;
  const exercisesLabel =
    summary.exerciseRecords === 1 ? "1 exercício" : `${summary.exerciseRecords} exercícios`;
  const notesLabel =
    summary.notes === 1 ? "1 anotação" : `${summary.notes} anotações`;

  return `${lessonsLabel}, ${reviewsLabel}, ${exercisesLabel}, ${notesLabel}`;
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  const reviewIds = new Set([
    ...Object.entries(backup.reviews.schedule)
      .filter(([, entry]) => entry.reviewCount > 0 || entry.lastReviewedAt !== null)
      .map(([id]) => id),
    ...Object.entries(backup.reviews.history)
      .filter(([, entries]) => entries.length > 0)
      .map(([id]) => id),
  ]);

  return {
    conceptsCompleted: Object.values(backup.progress.concepts).filter(
      ({ status }) => status === "COMPLETED",
    ).length,
    reviewRecords: reviewIds.size,
    exerciseRecords: Object.keys(backup.practice.results).length,
    timelineEntries: backup.timeline.lessons.reduce(
      (total, lesson) =>
        total + (lesson.startedAt === undefined ? 0 : 1) + (lesson.completedAt === undefined ? 0 : 1),
      0,
    ),
    masteryRecords: Object.keys(backup.mastery.concepts).length,
    notes: Object.keys(backup.notes.concepts).length,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseBackup(text: string, catalog: Catalog = {}): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) {
    throw new StorageError("CORRUPT_BACKUP", "O arquivo é grande demais para ser um backup do DevLife");
  }
  if (text.trim().length === 0) {
    throw new StorageError("CORRUPT_BACKUP", "O arquivo de backup está vazio");
  }

  let root: unknown;

  try {
    root = JSON.parse(text);
  } catch (error) {
    throw new StorageError(
      "CORRUPT_BACKUP",
      "O arquivo não é um JSON válido",
      error instanceof Error ? error.message : undefined,
    );
  }

  if (!isRecord(root)) {
    throw new StorageError("INVALID_STRUCTURE", "O arquivo não tem a estrutura de um backup do DevLife");
  }

  if (typeof root.version !== "number") {
    throw new StorageError("INVALID_STRUCTURE", "O arquivo não informa a versão do backup");
  }

  if (root.version !== BACKUP_VERSION) {
    throw new StorageError(
      "UNSUPPORTED_VERSION",
      `A versão ${root.version} do backup não é suportada (esta versão do DevLife lê a ${BACKUP_VERSION})`,
    );
  }

  const missing = REQUIRED_SECTIONS.filter((name) => root[name] === undefined);

  if (missing.length > 0) {
    throw new StorageError(
      "MISSING_SECTION",
      `Faltam seções obrigatórias no backup: ${missing.join(", ")}`,
      missing.join(","),
    );
  }

  const createdAt = toMoment(root.createdAt);

  if (createdAt === undefined) {
    throw new StorageError("INVALID_STRUCTURE", 'O campo "createdAt" não é uma data válida');
  }

  const progress = sanitizeProgress(root.progress, catalog);
  const timeline = sanitizeTimeline(root.timeline, catalog);
  const reviews = sanitizeReviews(root.reviews, catalog);
  const practice = sanitizePractice(root.practice, catalog);
  const mastery = sanitizeMastery(root.mastery, catalog);
  const notes = sanitizeNotes(root.notes ?? { concepts: {} }, catalog);

  // A date belongs to a lesson that has progress; any other would be lost.
  const dated = timeline.value.lessons.filter(
    (lesson) => lesson.conceptId in progress.value.concepts,
  );
  const orphanDates = timeline.value.lessons.length - dated.length;

  const backup: BackupFile = {
    version: BACKUP_VERSION,
    createdAt,
    progress: progress.value,
    timeline: { lessons: dated },
    reviews: reviews.value,
    practice: practice.value,
    mastery: mastery.value,
    notes: notes.value,
  };
  const dropped = [
    { section: "progress", ...count(progress) },
    { section: "timeline", invalid: timeline.invalid + orphanDates, unknown: timeline.unknown },
    { section: "reviews", ...count(reviews) },
    { section: "practice", ...count(practice) },
    { section: "mastery", ...count(mastery) },
    { section: "notes", ...count(notes) },
  ].filter((entry) => entry.invalid > 0 || entry.unknown > 0);

  return {
    backup,
    summary: summarizeBackup(backup),
    dropped,
    missingOptional: OPTIONAL_SECTIONS.filter((name) => root[name] === undefined),
  };
}

function count({ invalid, unknown }: { invalid: number; unknown: number }) {
  return { invalid, unknown };
}
