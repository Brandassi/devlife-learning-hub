import { concepts } from "../services/generatedData";
import { reloadNotesFromStorage } from "../services/conceptNotesService";
import { getAllExercises } from "../services/exerciseService";
import { getConceptMastery } from "../services/masteryService";
import { reloadPracticeFromStorage } from "../services/practiceService";
import { getVideoProgress, reloadProgressFromStorage } from "../services/progressService";
import { reloadReviewsFromStorage } from "../services/reviewService";
import { parseBackup, summarizeBackup } from "./backupValidation";
import type { ParsedBackup } from "./backupValidation";
import { StorageError, toStorageError } from "./errors";
import { localProvider } from "./providers";
import type { Catalog } from "./sanitize";
import { BACKUP_VERSION } from "./schema";
import type {
  BackupFile,
  BackupSummary,
  LessonDates,
  MasterySection,
  ProgressSection,
} from "./schema";
import { emptySnapshot } from "./snapshot";
import { flushStores, pushAfterRestore, registerMasterySource, withConceptIds } from "./syncService";

// Export and restore of the learner's data. Everything the app can regenerate
// (concepts, graph, resources, content, course metadata, videos) is left out:
// a backup holds only what the learner produced.

const RESULT_KEY = "devlife.restore.result";
const restoreListeners = new Set<(summary: BackupSummary) => void>();

export function subscribeToBackupRestore(listener: (summary: BackupSummary) => void): () => void {
  restoreListeners.add(listener);
  return () => {
    restoreListeners.delete(listener);
  };
}

export function synchronizeRestoredStoresInMemory(): void {
  reloadProgressFromStorage();
  reloadPracticeFromStorage();
  reloadReviewsFromStorage();
  reloadNotesFromStorage();
}

function getBackupCatalog(): Catalog {
  return {
    conceptIds: new Set(concepts.map((concept) => concept.id)),
    exerciseIds: new Set(getAllExercises().map((exercise) => exercise.id)),
  };
}

// How well each concept is known now, as the mastery model computes it. It is
// derived from progress, practice and review, so a restore never loads it back.
function computeMastery(): MasterySection {
  const records: MasterySection["concepts"] = {};

  for (const { id } of concepts) {
    const { conceptId: _conceptId, ...mastery } = getConceptMastery(id);

    void _conceptId;

    if (mastery.status !== "NOT_STARTED") {
      records[id] = mastery;
    }
  }

  return { snapshotAt: new Date().toISOString(), concepts: records };
}

// The sync keeps MySQL's mastery table up to date with it.
registerMasterySource(computeMastery);

// What the app sees now: the stores' own view, not just what is in the
// browser's storage. A learner who has not watched a video in the app still has
// the progress the generated data starts from, and that belongs in a backup.
async function collectBackup(): Promise<BackupFile> {
  flushStores();

  const stored = (await localProvider.loadSnapshot()) ?? emptySnapshot();
  const records: ProgressSection["concepts"] = {};
  const lessons: LessonDates[] = [];

  for (const { id } of concepts) {
    const progress = getVideoProgress(id);

    if (progress !== null) {
      const { startedAt, completedAt, ...record } = progress;

      records[id] = record;

      if (startedAt !== undefined || completedAt !== undefined) {
        lessons.push({
          conceptId: id,
          ...(startedAt === undefined ? {} : { startedAt }),
          ...(completedAt === undefined ? {} : { completedAt }),
        });
      }
    }
  }

  const lastConceptId = stored.progress.lastConceptId;

  const backup: BackupFile = {
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    progress: {
      lastConceptId: lastConceptId !== null && lastConceptId in records ? lastConceptId : null,
      concepts: records,
    },
    timeline: { lessons },
    reviews: stored.reviews,
    practice: stored.practice,
    mastery: computeMastery(),
    notes: stored.notes,
  };

  return withConceptIds(backup);
}

export async function getCurrentSummary(): Promise<BackupSummary> {
  return summarizeBackup(await collectBackup());
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function backupFileName(date: Date = new Date(), suffix = ""): string {
  return `devlife-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${suffix}.json`;
}

// Saves a backup of the current data as devlife-backup-YYYY-MM-DD.json.
export async function downloadBackup(suffix = ""): Promise<{ fileName: string; summary: BackupSummary }> {
  const backup = await collectBackup();
  const fileName = backupFileName(new Date(), suffix);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);

  return { fileName, summary: summarizeBackup(backup) };
}

// Reads and validates a backup file; throws a StorageError if it cannot be restored.
export async function readBackupFile(file: File): Promise<ParsedBackup> {
  if (file.size === 0) {
    throw new StorageError("CORRUPT_BACKUP", "O arquivo de backup está vazio");
  }
  if (file.size > 16 * 1024 * 1024) {
    throw new StorageError("CORRUPT_BACKUP", "O arquivo é grande demais para ser um backup do DevLife");
  }

  let text: string;

  try {
    text = await file.text();
  } catch (error) {
    throw new StorageError(
      "CORRUPT_BACKUP",
      "Não foi possível ler o arquivo",
      error instanceof Error ? error.message : undefined,
    );
  }

  return parseBackup(text, getBackupCatalog());
}

export interface RestoreResult {
  summary: BackupSummary;
  // MySQL could not be updated: the data is restored in the browser only.
  remoteError: { code: string; message: string } | null;
  copyFileName: string | null;
}

// Replaces the learner's data with the backup's. The browser's data is written
// all at once or not at all; if that fails nothing has changed. A section the
// file does not have is not touched (notes). All in-memory stores are refreshed
// immediately so summaries and derived counters match before and after reload.
export async function restoreBackup(
  parsed: ParsedBackup,
  { saveCopy, reload = true }: { saveCopy: boolean; reload?: boolean },
): Promise<RestoreResult> {
  let result: RestoreResult;

  try {
    const validated = parseBackup(JSON.stringify(parsed.backup), getBackupCatalog());
    const copy = saveCopy ? await downloadBackup("-before-restore") : null;

    flushStores();

    const backup: BackupFile = parsed.missingOptional.includes("notes")
      ? { ...validated.backup, notes: (await localProvider.loadNotes()) ?? { concepts: {} } }
      : validated.backup;

    await localProvider.saveSnapshot(backup);
    synchronizeRestoredStoresInMemory();

    const effectiveSummary = summarizeBackup(backup);
    restoreListeners.forEach((listener) => listener(effectiveSummary));

    const remoteError = await pushAfterRestore(backup);
    synchronizeRestoredStoresInMemory();

    const verifiedSummary = await getCurrentSummary();
    restoreListeners.forEach((listener) => listener(verifiedSummary));

    result = {
      summary: verifiedSummary,
      remoteError: remoteError ? { code: remoteError.code, message: remoteError.message } : null,
      copyFileName: copy?.fileName ?? null,
    };

    try {
      window.sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
    } catch {
      // The restore worked; only the confirmation message is lost.
    }
  } catch (error) {
    throw toStorageError(error);
  }

  if (!reload) {
    return result;
  }

  window.location.reload();

  return new Promise<RestoreResult>(() => undefined);
}

// The outcome of the restore that just reloaded the page. It is read and then
// cleared separately, so a component that renders twice does not lose it.
export function peekRestoreResult(): RestoreResult | null {
  try {
    const raw = window.sessionStorage.getItem(RESULT_KEY);

    return raw === null ? null : (JSON.parse(raw) as RestoreResult);
  } catch {
    return null;
  }
}

export function clearRestoreResult(): void {
  try {
    window.sessionStorage.removeItem(RESULT_KEY);
  } catch {
    // Nothing to clear.
  }
}
