import type { ConceptStatus } from "../types/Concept";
import type { Exercise } from "../types/Exercise";
import type {
  AreaReview,
  ConceptReview,
  ConceptScoreRef,
  ReviewEvaluation,
  ReviewHistoryEntry,
  ReviewPriority,
  ReviewQueueItem,
  ReviewRecord,
  ReviewSessionResult,
  ReviewSignals,
} from "../types/Review";
import { getExercisesByConceptId } from "./exerciseService";
import {
  concepts as generatedConcepts,
  knowledgeAreas as generatedAreas,
} from "./generatedData";
import { getConceptPracticeStats, subscribeToPractice } from "./practiceService";
import {
  getVideoProgress,
  subscribeToProgress,
  subscribeToVideoProgress,
} from "./progressService";
import { REVIEW_CONFIG, retentionScheduler } from "./reviewScoring";
import type { ReviewScheduler } from "./reviewScoring";
import { recordLearningEvent } from "../persistence/learningEventDispatcher";

// Legacy review records remain readable for backup compatibility. Lesson
// status is independent and is no longer changed by this service.
//
// This module still supports historical records used by older backups.

const STORAGE_KEY = "devlife.review.v1";
const STORAGE_VERSION = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
// Interactions fire with every video tick: the store is written at most this often.
const WRITE_INTERVAL_MS = 10000;
// Re-checks which concepts became due as time passes.
const CLOCK_INTERVAL_MS = 60000;
const HISTORY_LIMIT = 50;
const AREA_HIGHLIGHTS = 3;

interface StoredReview {
  version: typeof STORAGE_VERSION;
  records: Record<string, ReviewRecord>;
}

// Extension point: where review questions come from. The default uses the
// exercises of the concept; a provider can return generated questions instead.
export interface ReviewQuestionProvider {
  getQuestions(conceptId: string): readonly Exercise[];
}

const exerciseQuestionProvider: ReviewQuestionProvider = {
  getQuestions: getExercisesByConceptId,
};

const conceptById = new Map(generatedConcepts.map((c) => [c.id, c]));
const areaTitleById = new Map(generatedAreas.map((a) => [a.id, a.title]));

const listeners = new Set<() => void>();

let scheduler: ReviewScheduler = retentionScheduler;
let questionProvider: ReviewQuestionProvider = exerciseQuestionProvider;
let records: Map<string, ReviewRecord> | null = null;
let revision = 0;
let dueSignature = "";
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let reloadingFromStorage = false;

function emptyRecord(): ReviewRecord {
  return {
    lastReviewedAt: null,
    lastInteractionAt: null,
    reviewCount: 0,
    successfulReviews: 0,
    failedReviews: 0,
    reviewScore: 0,
    history: [],
  };
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function toDate(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function toHistory(value: unknown): ReviewHistoryEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item): ReviewHistoryEntry[] => {
    if (typeof item !== "object" || item === null) {
      return [];
    }

    const { at, outcome, correct, total, scoreBefore, scoreAfter } =
      item as Partial<ReviewHistoryEntry>;

    if (
      toDate(at) === null ||
      (outcome !== "passed" && outcome !== "failed") ||
      typeof scoreBefore !== "number" ||
      typeof scoreAfter !== "number"
    ) {
      return [];
    }

    return [
      {
        at: at as string,
        outcome,
        correct: toCount(correct),
        total: toCount(total),
        scoreBefore,
        scoreAfter,
      },
    ];
  });
}

function toRecord(value: unknown): ReviewRecord | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const raw = value as Partial<ReviewRecord>;

  return {
    lastReviewedAt: toDate(raw.lastReviewedAt),
    lastInteractionAt: toDate(raw.lastInteractionAt),
    reviewCount: toCount(raw.reviewCount),
    successfulReviews: toCount(raw.successfulReviews),
    failedReviews: toCount(raw.failedReviews),
    reviewScore: typeof raw.reviewScore === "number" ? raw.reviewScore : 0,
    history: toHistory(raw.history).slice(-HISTORY_LIMIT),
  };
}

function readStored(): Map<string, ReviewRecord> {
  const loaded = new Map<string, ReviewRecord>();

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredReview> | null =
      raw === null ? null : JSON.parse(raw);

    if (
      stored?.version === STORAGE_VERSION &&
      typeof stored.records === "object" &&
      stored.records !== null
    ) {
      for (const [id, value] of Object.entries(stored.records)) {
        const record = conceptById.has(id) ? toRecord(value) : null;

        if (record) {
          loaded.set(id, record);
        }
      }
    }
  } catch {
    // Unavailable storage or corrupted JSON: behave as if nothing was saved.
  }

  return loaded;
}

function getRecords(): Map<string, ReviewRecord> {
  records ??= readStored();

  return records;
}

function writeNow(): void {
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }

  const stored: StoredReview = {
    version: STORAGE_VERSION,
    records: Object.fromEntries(getRecords()),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: reviews still work for this session in memory.
  }
}

function scheduleWrite(): void {
  writeTimer ??= setTimeout(writeNow, WRITE_INTERVAL_MS);
}

function getOrCreateRecord(conceptId: string): ReviewRecord {
  const all = getRecords();
  const existing = all.get(conceptId);

  if (existing) {
    return existing;
  }

  const created = emptyRecord();

  all.set(conceptId, created);

  return created;
}

function toMs(value: string | null): number | null {
  return value === null ? null : Date.parse(value);
}

function buildSignals(conceptId: string, nowMs: number): ReviewSignals {
  const video = getVideoProgress(conceptId);
  const practice = getConceptPracticeStats(conceptId);
  const record = getRecords().get(conceptId);
  const reviewedMs = toMs(record?.lastReviewedAt ?? null);
  // The latest of any interaction counts: watching, practicing or reviewing.
  const interactionMs = [
    toMs(record?.lastInteractionAt ?? null),
    toMs(video?.completedAt ?? null),
    toMs(video?.startedAt ?? null),
    toMs(practice.lastPracticedAt),
    reviewedMs,
  ].reduce<number | null>(
    (latest, ms) => (ms === null || (latest !== null && latest >= ms) ? latest : ms),
    null,
  );

  return {
    videoCompleted: video?.status === "COMPLETED",
    watchedPercent: video?.watchedPercent ?? 0,
    reviewable: questionProvider.getQuestions(conceptId).length > 0,
    totalExercises: practice.totalExercises,
    completedExercises: practice.completedExercises,
    accuracy: practice.accuracy,
    successfulReviews: record?.successfulReviews ?? 0,
    failedReviews: record?.failedReviews ?? 0,
    daysSinceInteraction:
      interactionMs === null ? null : (nowMs - interactionMs) / DAY_MS,
    daysSinceReview: reviewedMs === null ? null : (nowMs - reviewedMs) / DAY_MS,
    lastReviewFailed: record?.history.at(-1)?.outcome === "failed",
  };
}

function evaluateConcept(conceptId: string, nowMs: number): ReviewEvaluation {
  return scheduler.evaluate(buildSignals(conceptId, nowMs));
}

function getDueIds(nowMs: number): string[] {
  return generatedConcepts
    .filter((concept) => evaluateConcept(concept.id, nowMs).needsReview)
    .map((concept) => concept.id);
}

function publish(): void {
  revision += 1;
  dueSignature = getDueIds(Date.now()).join("|");
  listeners.forEach((listener) => listener());
}

export function subscribeToReview(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

// Changes when a review, the practice or a concept status changes, and when
// time makes concepts due. Not on every video tick.
export function getReviewRevision(): number {
  return revision;
}

// Concepts watched before the review engine existed carry no dates: their
// memory starts counting from the first time they are seen.
function seedBaseline(): void {
  const nowIso = new Date().toISOString();
  let changed = false;

  for (const { id } of generatedConcepts) {
    const progress = getVideoProgress(id);
    if (
      progress?.status === "COMPLETED" &&
      progress.startedAt === undefined &&
      progress.completedAt === undefined &&
      getRecords().get(id)?.lastInteractionAt == null
    ) {
      getOrCreateRecord(id).lastInteractionAt = nowIso;
      changed = true;
    }
  }

  if (changed) {
    writeNow();
  }
}

function touchInteraction(conceptId: string): void {
  if (reloadingFromStorage) {
    return;
  }
  const progress = getVideoProgress(conceptId);
  if (!progress || progress.status === "NOT_STARTED") {
    return;
  }
  getOrCreateRecord(conceptId).lastInteractionAt = new Date().toISOString();
  scheduleWrite();
}

export function reloadReviewsFromStorage(): void {
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  reloadingFromStorage = true;
  try {
    records = readStored();
    seedBaseline();
  } finally {
    reloadingFromStorage = false;
  }
  publish();
}

function startTracking(): void {
  seedBaseline();
  dueSignature = getDueIds(Date.now()).join("|");

  // Watching is an interaction (the video engine keeps no dates).
  for (const { id } of generatedConcepts) {
    subscribeToVideoProgress(id, () => touchInteraction(id));
  }

  // Status changes of the video, and any exercise answered.
  subscribeToProgress(() => {
    seedBaseline();
    publish();
  });
  subscribeToPractice(publish);

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      reloadReviewsFromStorage();
    }
  });
  window.addEventListener("pagehide", () => {
    if (writeTimer !== null) {
      writeNow();
    }
  });

  // Time alone can make a concept due: check it now and then.
  const checkClock = () => {
    if (getDueIds(Date.now()).join("|") !== dueSignature) {
      publish();
    }
  };

  window.setInterval(checkClock, CLOCK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      checkClock();
    }
  });
}

if (typeof window !== "undefined") {
  startTracking();
}

// Extension points -----------------------------------------------------------

export function setReviewScheduler(next: ReviewScheduler): void {
  scheduler = next;
  publish();
}

export function setReviewQuestionProvider(next: ReviewQuestionProvider): void {
  questionProvider = next;
  publish();
}

export function getReviewQuestions(conceptId: string): readonly Exercise[] {
  return questionProvider.getQuestions(conceptId);
}

// Status ---------------------------------------------------------------------

// Review scheduling remains available to legacy records; lesson status is now
// derived only from video progress.
export function applyReviewStatus(
  _conceptId: string,
  status: ConceptStatus,
): ConceptStatus {
  return status;
}

export function getConceptReview(
  conceptId: string,
  nowMs: number = Date.now(),
): ConceptReview {
  const signals = buildSignals(conceptId, nowMs);
  const evaluation = scheduler.evaluate(signals);
  const record = getRecords().get(conceptId);
  const dueInDays = scheduler.predictDueInDays(signals);
  const videoStatus = getVideoProgress(conceptId)?.status ?? "NOT_STARTED";

  return {
    ...evaluation,
    conceptId,
    status: videoStatus,
    reviewable: signals.reviewable,
    videoCompleted: signals.videoCompleted,
    reviewCount: record?.reviewCount ?? 0,
    successfulReviews: record?.successfulReviews ?? 0,
    failedReviews: record?.failedReviews ?? 0,
    lastReviewedAt: record?.lastReviewedAt ?? null,
    lastInteractionAt: record?.lastInteractionAt ?? null,
    nextSuggestedReviewAt:
      dueInDays === null
        ? null
        : new Date(nowMs + dueInDays * DAY_MS).toISOString(),
    history: record?.history ?? [],
  };
}

// Queue ----------------------------------------------------------------------

const priorityRank: Record<ReviewPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

// Concepts that need review, lowest score first.
export function getReviewQueue(limit?: number): ReviewQueueItem[] {
  const nowMs = Date.now();
  const queue = generatedConcepts.flatMap((concept): ReviewQueueItem[] => {
    const evaluation = evaluateConcept(concept.id, nowMs);

    if (!evaluation.needsReview) {
      return [];
    }

    return [
      {
        conceptId: concept.id,
        title: concept.title,
        areaId: concept.areaId,
        areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
        priority: evaluation.priority,
        score: evaluation.score,
        lastReviewedAt: getRecords().get(concept.id)?.lastReviewedAt ?? null,
        reasons: evaluation.reasons,
      },
    ];
  });

  queue.sort(
    (a, b) =>
      a.score - b.score ||
      priorityRank[a.priority] - priorityRank[b.priority] ||
      a.title.localeCompare(b.title),
  );

  return limit === undefined ? queue : queue.slice(0, limit);
}

// Areas ----------------------------------------------------------------------

export function getAreaReview(areaId: string): AreaReview {
  const nowMs = Date.now();
  const learned: (ConceptScoreRef & { needsReview: boolean })[] = [];

  for (const concept of generatedConcepts) {
    if (concept.areaId !== areaId) {
      continue;
    }

    const signals = buildSignals(concept.id, nowMs);

    if (signals.videoCompleted) {
      const evaluation = scheduler.evaluate(signals);

      learned.push({
        id: concept.id,
        title: concept.title,
        score: evaluation.score,
        needsReview: evaluation.needsReview,
      });
    }
  }

  const toRef = ({ id, title, score }: ConceptScoreRef): ConceptScoreRef => ({
    id,
    title,
    score,
  });
  const byScore = [...learned].sort((a, b) => a.score - b.score);

  return {
    needingReview: byScore.filter((c) => c.needsReview).map(toRef),
    averageScore:
      learned.length === 0
        ? null
        : Math.round(
            learned.reduce((sum, c) => sum + c.score, 0) / learned.length,
          ),
    strongest: byScore.slice(-AREA_HIGHLIGHTS).reverse().map(toRef),
    weakest: byScore.slice(0, AREA_HIGHLIGHTS).map(toRef),
  };
}

// Reviews finished since a moment, across every concept (read-only).
export function countReviewsSince(sinceMs: number): number {
  let count = 0;

  for (const record of getRecords().values()) {
    count += record.history.filter((entry) => Date.parse(entry.at) >= sinceMs)
      .length;
  }

  return count;
}

// Completing a review ---------------------------------------------------------

// Records a finished review of a concept: updates the counters, the history
// and the score, which in turn updates the concept status everywhere.
// scoreBefore is the score the session started with; the exercises answered
// during the session already changed the practice results.
export function completeReview(
  conceptId: string,
  result: { correct: number; total: number; scoreBefore?: number },
): ReviewSessionResult {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const record = getOrCreateRecord(conceptId);
  const scoreBefore =
    result.scoreBefore ?? evaluateConcept(conceptId, nowMs).score;
  const passed =
    result.total > 0 &&
    result.correct / result.total >= REVIEW_CONFIG.passRatio;

  record.reviewCount += 1;
  record.lastReviewedAt = nowIso;
  record.lastInteractionAt = nowIso;

  if (passed) {
    record.successfulReviews += 1;
  } else {
    record.failedReviews += 1;
  }

  const scoreAfter = evaluateConcept(conceptId, nowMs).score;

  record.reviewScore = scoreAfter;
  const entry: ReviewHistoryEntry = {
    at: nowIso,
    outcome: passed ? "passed" : "failed",
    correct: result.correct,
    total: result.total,
    scoreBefore,
    scoreAfter,
  };

  record.history = [...record.history, entry].slice(-HISTORY_LIMIT);

  writeNow();
  publish();
  recordLearningEvent({
    eventType: passed ? "REVIEW_PASSED" : "REVIEW_FAILED",
    conceptId,
    payload: { correct: result.correct, total: result.total, scoreBefore, scoreAfter },
  });

  return {
    conceptId,
    outcome: passed ? "passed" : "failed",
    correct: result.correct,
    total: result.total,
    scoreBefore,
    scoreAfter,
  };
}
