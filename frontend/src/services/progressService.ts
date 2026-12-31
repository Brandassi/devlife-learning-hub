import type { ConceptStatus } from "../types/Concept";
import type { Course } from "../types/Course";
import type { VideoProgress } from "../types/Progress";
import {
  COMPLETION_THRESHOLD,
  isLearned,
  statusFromWatchedPercent,
} from "../utils/status";
import { concepts as generatedConcepts, knowledgeAreas as generatedAreas } from "./generatedData";
import { isVideoId, parseTrackedVideo } from "./videoCoverage";
import { applyYouTubeCheckpoint, coverageOf, resumeSeconds } from "./youtubeProgress";
import type { Checkpoint } from "./youtubeProgress";
import { crossedMilestone, recordLearningEvent } from "../persistence/learningEventDispatcher";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import { getPlatformSession, subscribeToPlatformSession } from "../platform/identity/session";
import { getLocalDataOwner } from "../platform/ownership/localOwnership";
import {
  getStoredCourseOverride,
  getStoredCustomLessonIds,
  isCustomCourseProgressId,
} from "./customCourseStorage";
import {
  hasCelebratedCourseCompletion,
  markCourseCompletionCelebrated,
  openCourseCompletedModal,
  triggerCourseCompletedCelebration,
  triggerLessonConfetti,
} from "./celebrationService";

// Local progress layer. The lesson video is the source of truth: watching it
// updates a per-concept record in localStorage, and everything else (concept
// status, current/next concept, course and area percentages) is derived from
// those records. Manual completion enters the same status store.
//
// The generated JSON is only the baseline until the learner updates progress.

const STORAGE_KEY = "devlife.progress.v2";
const LEGACY_STORAGE_KEY = "devlife.progress.v1";
const YOUTUBE_RESUME_STORAGE_KEY = "devlife.youtubeResume.v1";
const STORAGE_VERSION = 2;
const YOUTUBE_RESUME_VERSION = 1;

// Playback fires many updates per second; the store is written at most this often.
const WRITE_INTERVAL_MS = 4000;

interface StoredProgress {
  version: typeof STORAGE_VERSION;
  concepts: Record<string, VideoProgress>;
  lastConceptId: string | null;
  updatedAt: string;
  userId?: string;
  courseId?: string;
}

interface YouTubeResumePosition {
  videoId: string;
  position: number;
  duration: number;
}

interface StoredYouTubeResume {
  version: typeof YOUTUBE_RESUME_VERSION;
  concepts: Record<string, YouTubeResumePosition>;
  userId?: string;
  courseId?: string;
}

export interface ProgressSnapshot {
  userId: string;
  courseId: string;
  revision: number;
  statusById: ReadonlyMap<string, ConceptStatus>;
  // Concepts completed in the learning path.
  completedIds: ReadonlySet<string>;
  currentConceptId: string | null;
  nextConceptId: string | null;
  recommendedConceptId: string | null;
}

export function shouldEmitLessonStarted(previous: VideoProgress | undefined): boolean {
  return previous === undefined || previous.status === "NOT_STARTED";
}

export function shouldEmitLessonCompleted(previous: VideoProgress | undefined): boolean {
  return previous?.status !== "COMPLETED";
}

// The generated concept order is the learning path.
const nativePathIds: string[] = generatedConcepts.map((concept) => concept.id);

const revisionListeners = new Set<() => void>();
const videoListeners = new Map<string, Set<() => void>>();

let records: Map<string, VideoProgress> | null = null;
let youtubeResumeRecords: Map<string, YouTubeResumePosition> | null = null;
let lastConceptId: string | null = null;
let revision = 0;
let snapshot: ProgressSnapshot | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let progressCourseId = DEFAULT_COURSE_ID;

interface ProgressScope {
  userId: string;
  courseId: string;
  key: string;
  progressStorageKey: string;
  youtubeStorageKey: string;
}

let activeScope: ProgressScope | null = null;

function getPathIds(courseId = progressCourseId): string[] {
  const storedIds = getStoredCustomLessonIds(courseId);
  if (storedIds.length > 0) {
    return storedIds;
  }
  if (courseId === DEFAULT_COURSE_ID) {
    const override = getStoredCourseOverride(DEFAULT_COURSE_ID);
    if (override && Array.isArray(override.lessons)) {
      return [];
    }
    return nativePathIds;
  }
  return [];
}

function isAcceptedProgressId(id: string, courseId = progressCourseId): boolean {
  if (courseId === DEFAULT_COURSE_ID && nativePathIds.includes(id)) {
    return true;
  }
  return isCustomCourseProgressId(courseId, id);
}

function isCurrentLessonId(id: string, courseId = progressCourseId): boolean {
  return getPathIds(courseId).includes(id);
}

function scopedStorageKey(base: string, userId: string, courseId: string): string {
  return `${base}:${encodeURIComponent(userId)}:${encodeURIComponent(courseId)}`;
}

function requestedScope(): ProgressScope {
  const userId = String(getPlatformSession().userId);
  const courseId = progressCourseId;

  return {
    userId,
    courseId,
    key: `${userId}\u0000${courseId}`,
    progressStorageKey: scopedStorageKey(STORAGE_KEY, userId, courseId),
    youtubeStorageKey: scopedStorageKey(YOUTUBE_RESUME_STORAGE_KEY, userId, courseId),
  };
}

function writeStoredForScope(scope: ProgressScope): void {
  if (typeof window === "undefined" || records === null) {
    return;
  }

  const stored: StoredProgress = {
    version: STORAGE_VERSION,
    userId: scope.userId,
    courseId: scope.courseId,
    // Keep retired custom-lesson records in this course's owner-scoped store.
    // They are not included in the live progress snapshot, but remain recoverable.
    concepts: Object.fromEntries(
      [...(records ?? new Map())].filter(([id]) => isAcceptedProgressId(id, scope.courseId)),
    ),
    lastConceptId,
    updatedAt: new Date().toISOString(),
  };

  try {
    const serialized = JSON.stringify(stored);
    window.localStorage.setItem(scope.progressStorageKey, serialized);
    if (
      scope.courseId === DEFAULT_COURSE_ID &&
      (getLocalDataOwner() === scope.userId || getLocalDataOwner() === null)
    ) {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    }
  } catch {
    // Quota or privacy mode: progress still works for this session in memory.
  }
}

function writeYouTubeResumeRecordsForScope(scope: ProgressScope): void {
  if (typeof window === "undefined" || youtubeResumeRecords === null) {
    return;
  }

  const stored: StoredYouTubeResume = {
    version: YOUTUBE_RESUME_VERSION,
    userId: scope.userId,
    courseId: scope.courseId,
    concepts: Object.fromEntries(
      [...(youtubeResumeRecords ?? new Map())].filter(([id]) => isAcceptedProgressId(id, scope.courseId)),
    ),
  };

  try {
    window.localStorage.setItem(scope.youtubeStorageKey, JSON.stringify(stored));
  } catch {
    // Resume continues to work in memory for this session when storage is unavailable.
  }
}

function synchronizeScope(): boolean {
  const next = requestedScope();

  if (activeScope?.key === next.key) {
    return false;
  }

  if (activeScope !== null) {
    if (writeTimer !== null) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }

    writeStoredForScope(activeScope);
    writeYouTubeResumeRecordsForScope(activeScope);
  }

  activeScope = next;
  records = null;
  youtubeResumeRecords = null;
  lastConceptId = null;
  snapshot = null;
  revision += 1;
  return true;
}

function ensureScope(): ProgressScope {
  synchronizeScope();
  return activeScope!;
}

function notifyScopeChanged(): void {
  revisionListeners.forEach((listener) => listener());
  videoListeners.forEach((_, conceptId) => notifyVideo(conceptId));
}

export function setProgressCourseId(courseId: string): void {
  if (progressCourseId === courseId) {
    return;
  }

  progressCourseId = courseId;
  if (activeScope !== null && synchronizeScope()) {
    notifyScopeChanged();
  }
}

subscribeToPlatformSession(() => {
  if (synchronizeScope()) {
    notifyScopeChanged();
  }
});

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function toDate(value: unknown): string | undefined {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

// A record only carries the dates it has: absent ones stay absent.
function withDates(
  record: Omit<VideoProgress, "startedAt" | "completedAt">,
  startedAt: string | undefined,
  completedAt: string | undefined,
): VideoProgress {
  return {
    ...record,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
}

function sanitize(value: unknown): VideoProgress | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const { currentTime, duration, watchedPercent, startedAt, completedAt } =
    value as Partial<VideoProgress>;
  const rawStatus = (value as Record<string, unknown>).status;

  if (
    !isFiniteNumber(currentTime) ||
    !isFiniteNumber(duration) ||
    !isFiniteNumber(watchedPercent)
  ) {
    return null;
  }

  const status: ConceptStatus =
    rawStatus === "COMPLETED" ||
    rawStatus === "REVIEW_NEEDED" ||
    watchedPercent >= 98
      ? "COMPLETED"
      : rawStatus === "IN_PROGRESS" || currentTime > 0 || watchedPercent > 0
        ? "IN_PROGRESS"
        : "NOT_STARTED";

  const video = parseTrackedVideo((value as Record<string, unknown>).video);

  return {
    ...withDates({ currentTime, duration, watchedPercent, status }, toDate(startedAt), toDate(completedAt)),
    ...(video === undefined ? {} : { video }),
  };
}

function readStoredRecordsOnly(
  scope: ProgressScope,
  extraAcceptedIds?: ReadonlySet<string>,
): { loaded: Map<string, VideoProgress>; storedLastConceptId: string | null } | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const owner = getLocalDataOwner();
    const raw =
      window.localStorage.getItem(scope.progressStorageKey) ??
      (scope.courseId === DEFAULT_COURSE_ID &&
      (owner === scope.userId || owner === null)
        ? window.localStorage.getItem(STORAGE_KEY)
        : null);

    if (raw === null) {
      return null;
    }

    const stored: Partial<StoredProgress> = JSON.parse(raw);

    if (
      stored.version !== STORAGE_VERSION ||
      typeof stored.concepts !== "object" ||
      stored.concepts === null ||
      (stored.userId !== undefined && stored.userId !== scope.userId) ||
      (stored.courseId !== undefined && stored.courseId !== scope.courseId)
    ) {
      return null;
    }

    const loaded = new Map<string, VideoProgress>();

    for (const [id, value] of Object.entries(stored.concepts)) {
      const accepted =
        isAcceptedProgressId(id, scope.courseId) || Boolean(extraAcceptedIds?.has(id));
      const record = accepted ? sanitize(value) : null;

      if (record) {
        loaded.set(id, record);
      }
    }

    const storedLastConceptId =
      typeof stored.lastConceptId === "string" &&
      isCurrentLessonId(stored.lastConceptId, scope.courseId)
        ? stored.lastConceptId
        : null;

    return { loaded, storedLastConceptId };
  } catch {
    // Unavailable storage or corrupted JSON: behave as if nothing was saved.
    return null;
  }
}

function readStored(scope: ProgressScope): Map<string, VideoProgress> | null {
  const parsed = readStoredRecordsOnly(scope);
  if (parsed === null) {
    return null;
  }
  lastConceptId = parsed.storedLastConceptId;
  return parsed.loaded;
}

function readYouTubeResumeRecords(scope: ProgressScope): Map<string, YouTubeResumePosition> {
  if (typeof window === "undefined") {
    return new Map();
  }

  try {
    const raw =
      window.localStorage.getItem(scope.youtubeStorageKey) ??
      (scope.courseId === DEFAULT_COURSE_ID &&
      getLocalDataOwner() === scope.userId
        ? window.localStorage.getItem(YOUTUBE_RESUME_STORAGE_KEY)
        : null);

    if (raw === null) {
      return new Map();
    }

    const stored: Partial<StoredYouTubeResume> = JSON.parse(raw);

    if (
      stored.version !== YOUTUBE_RESUME_VERSION ||
      typeof stored.concepts !== "object" ||
      stored.concepts === null ||
      (stored.userId !== undefined && stored.userId !== scope.userId) ||
      (stored.courseId !== undefined && stored.courseId !== scope.courseId)
    ) {
      return new Map();
    }

    return new Map(
      Object.entries(stored.concepts).flatMap(([conceptId, value]) => {
        const entry = value as Partial<YouTubeResumePosition>;

        if (
          !isAcceptedProgressId(conceptId, scope.courseId) ||
          !isVideoId(entry.videoId) ||
          !isFiniteNumber(entry.position) ||
          !isFiniteNumber(entry.duration) ||
          entry.duration <= 0 ||
          entry.position < 0 ||
          entry.position > entry.duration
        ) {
          return [];
        }

        return [[conceptId, { videoId: entry.videoId, position: entry.position, duration: entry.duration }]];
      }),
    );
  } catch {
    return new Map();
  }
}

function getYouTubeResumeRecords(): Map<string, YouTubeResumePosition> {
  youtubeResumeRecords ??= readYouTubeResumeRecords(ensureScope());
  return youtubeResumeRecords;
}

function writeYouTubeResumeRecords(): void {
  writeYouTubeResumeRecordsForScope(ensureScope());
}

// Migration: the previous version stored only the set of completed concepts.
function readLegacyCompleted(scope: ProgressScope): string[] | null {
  try {
    if (
      scope.courseId !== DEFAULT_COURSE_ID ||
      getLocalDataOwner() !== scope.userId
    ) {
      return null;
    }

    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);

    if (raw === null) {
      return null;
    }

    const stored: { completedConceptIds?: unknown } = JSON.parse(raw);

    return Array.isArray(stored.completedConceptIds)
      ? stored.completedConceptIds.filter(
          (id): id is string => typeof id === "string" && isAcceptedProgressId(id, scope.courseId),
        )
      : null;
  } catch {
    return null;
  }
}

function seedRecords(scope: ProgressScope): Map<string, VideoProgress> {
  const completed = readLegacyCompleted(scope) ?? [];

  return new Map(
    completed.map((id) => [
      id,
      { currentTime: 0, duration: 0, watchedPercent: 100, status: "COMPLETED" },
    ]),
  );
}

function getRecords(): Map<string, VideoProgress> {
  const scope = ensureScope();
  records ??= readStored(scope) ?? seedRecords(scope);

  return records;
}

function writeStored(): void {
  writeStoredForScope(ensureScope());
}

function writeNow(): void {
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }

  writeStored();
}

// Writes any pending progress right away (pause, end, leaving the page).
export function flushProgress(): void {
  if (writeTimer !== null) {
    writeNow();
  }
}

function scheduleWrite(): void {
  writeTimer ??= setTimeout(() => {
    writeTimer = null;
    writeStored();
  }, WRITE_INTERVAL_MS);
}

function publish(): void {
  revision += 1;
  snapshot = null;
  revisionListeners.forEach((listener) => listener());
}

function notifyVideo(conceptId: string): void {
  videoListeners.get(conceptId)?.forEach((listener) => listener());
}

function checkAndCelebrateCourseCompletion(wasCompletedBefore: boolean): boolean {
  const scope = ensureScope();
  const pathIds = getPathIds(scope.courseId);
  if (wasCompletedBefore || pathIds.length === 0) {
    return false;
  }

  const all = getRecords();
  const completedCount = pathIds.filter((id) =>
    isLearned(all.get(id)?.status ?? "NOT_STARTED"),
  ).length;

  if (completedCount >= pathIds.length && !hasCelebratedCourseCompletion(scope.key)) {
    markCourseCompletionCelebrated(scope.key);
    triggerCourseCompletedCelebration();
    openCourseCompletedModal();
    return true;
  }

  return false;
}

export function subscribeToProgress(listener: () => void): () => void {
  revisionListeners.add(listener);

  return () => revisionListeners.delete(listener);
}

// Changes when a concept changes status, not on every playback tick; lets React
// re-read derived data without re-rendering while a video plays.
export function getProgressRevision(): number {
  ensureScope();
  return revision;
}

export function subscribeToVideoProgress(
  conceptId: string,
  listener: () => void,
): () => void {
  const listeners = videoListeners.get(conceptId) ?? new Set<() => void>();

  listeners.add(listener);
  videoListeners.set(conceptId, listeners);

  return () => {
    listeners.delete(listener);
  };
}

// Keeps its identity until the record changes, so it works as a store snapshot.
export function getVideoProgress(conceptId: string): VideoProgress | null {
  return getRecords().get(conceptId) ?? null;
}

// Course edits can reorder, add or remove custom lessons without changing the
// user/course storage scope. Invalidate the derived path state while retaining
// the records for lessons that still exist (and the archived records).
export function refreshProgressStructure(): void {
  revision += 1;
  snapshot = null;
  revisionListeners.forEach((listener) => listener());
}

export function reloadProgressFromStorage(): void {
  if (writeTimer !== null) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }

  const scope = ensureScope();
  if (typeof window !== "undefined") {
    try {
      const unscopedRaw = window.localStorage.getItem(STORAGE_KEY);
      const defaultScopedKey = scopedStorageKey(STORAGE_KEY, scope.userId, DEFAULT_COURSE_ID);
      if (unscopedRaw !== null) {
        window.localStorage.setItem(defaultScopedKey, unscopedRaw);
      }
      window.localStorage.removeItem(scopedStorageKey(YOUTUBE_RESUME_STORAGE_KEY, scope.userId, DEFAULT_COURSE_ID));
    } catch {
      // Storage blocked: in-memory reload below still resets cached state.
    }
  }

  records = null;
  youtubeResumeRecords = null;
  lastConceptId = null;
  snapshot = null;
  getRecords();
  publish();
  videoListeners.forEach((_, conceptId) => notifyVideo(conceptId));
}

if (typeof window !== "undefined") {
  // Keeps several open tabs in sync.
  window.addEventListener("storage", (event) => {
    const scope = ensureScope();

    if (
      event.key === scope.youtubeStorageKey ||
      (scope.courseId === DEFAULT_COURSE_ID && event.key === YOUTUBE_RESUME_STORAGE_KEY) ||
      event.key === null
    ) {
      youtubeResumeRecords = null;
    }

    if (
      event.key === scope.progressStorageKey ||
      (scope.courseId === DEFAULT_COURSE_ID && event.key === STORAGE_KEY) ||
      event.key === null
    ) {
      if (writeTimer !== null) {
        clearTimeout(writeTimer);
        writeTimer = null;
      }
      records = null;
      lastConceptId = null;
      publish();
      videoListeners.forEach((_, conceptId) => notifyVideo(conceptId));
    }
  });

  window.addEventListener("pagehide", flushProgress);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushProgress();
    }
  });
}

// Where playback should start: the saved position, unless the video was
// watched to the end (then it starts over).
export function getResumeTime(conceptId: string, duration: number): number {
  const record = getRecords().get(conceptId);

  if (
    !record ||
    !isFiniteNumber(duration) ||
    duration <= 0 ||
    record.currentTime <= 0 ||
    record.currentTime >= duration ||
    (record.currentTime / duration) * 100 >= COMPLETION_THRESHOLD
  ) {
    return 0;
  }

  return record.currentTime;
}

// Saves a playback position. Called while the video plays: the first call marks
// the concept as started, and reaching the completion threshold completes it.
export function recordVideoProgress(
  conceptId: string,
  currentTime: number,
  duration: number,
): void {
  if (
    !isCurrentLessonId(conceptId) ||
    !isFiniteNumber(currentTime) ||
    !isFiniteNumber(duration) ||
    duration <= 0
  ) {
    return;
  }

  const all = getRecords();
  const previous = all.get(conceptId);
  const pathIds = getPathIds();
  const wasAllCompleted =
    pathIds.length > 0 &&
    pathIds.every((id) => isLearned(all.get(id)?.status ?? "NOT_STARTED"));
  const position = Math.min(Math.max(currentTime, 0), duration);
  const reached = (position / duration) * 100;
  // A started video is at least at 1%, so it never reads as NOT_STARTED.
  const reachedCompletion = reached >= COMPLETION_THRESHOLD;
  const watchedPercent =
    Math.round(
      Math.min(
        Math.max(previous?.watchedPercent ?? 0, reachedCompletion ? 100 : reached, 1),
        100,
      ) * 100,
    ) / 100;
  const status: ConceptStatus =
    previous?.status === "COMPLETED"
      ? "COMPLETED"
      : statusFromWatchedPercent(watchedPercent);
  // The first play starts the concept, and the step into "learned" completes
  // it; neither date is ever rewritten, and a record that had no date when it
  // was seeded (the baseline) keeps having none.
  const now = new Date().toISOString();
  const startedAt = previous ? previous.startedAt : now;
  const completedAt =
    previous?.completedAt ??
    (isLearned(status) && !(previous && isLearned(previous.status))
      ? now
      : undefined);

  // What the learner did, as events: the first play starts the lesson, and each quarter of the video is a checkpoint.
  if (shouldEmitLessonStarted(previous)) {
    recordLearningEvent({ eventType: "LESSON_STARTED", conceptId, payload: { source: "video" } });
  }

  const milestone = crossedMilestone(previous?.watchedPercent ?? 0, watchedPercent);

  if (milestone !== null) {
    recordLearningEvent({
      eventType: "VIDEO_MILESTONE",
      conceptId,
      payload: { percent: milestone, positionSeconds: Math.round(position), durationSeconds: Math.round(duration) },
    });
  }

  all.set(
    conceptId,
    withDates(
      {
        currentTime: Math.round(position * 1000) / 1000,
        duration: Math.round(duration * 1000) / 1000,
        watchedPercent,
        status,
      },
      startedAt,
      completedAt,
    ),
  );
  lastConceptId = conceptId;
  notifyVideo(conceptId);

  if (previous?.status !== status) {
    publish();
    writeNow();
    if (status === "COMPLETED") {
      if (!checkAndCelebrateCourseCompletion(wasAllCompleted)) {
        triggerLessonConfetti();
      }
    }
    return;
  }

  scheduleWrite();
}

// A checkpoint of a YouTube lesson (services/youtubeProgress.ts): the stretches watched, not the position, decide the
// progress. Called at checkpoints (pause, every few seconds of playing, leaving), never on every reading of the player.
// A lesson that is already COMPLETED is left as it is.
export function recordYouTubeCheckpoint(conceptId: string, checkpoint: Checkpoint): void {
  if (!isCurrentLessonId(conceptId)) {
    return;
  }

  const all = getRecords();
  const previous = all.get(conceptId);

  if (previous?.status === "COMPLETED" && previous.video?.id === checkpoint.videoId) {
    return;
  }

  const pathIds = getPathIds();
  const wasAllCompleted =
    pathIds.length > 0 &&
    pathIds.every((id) => isLearned(all.get(id)?.status ?? "NOT_STARTED"));
  const next = applyYouTubeCheckpoint(
    previous?.video?.id === checkpoint.videoId ? previous : undefined,
    checkpoint,
    new Date().toISOString(),
  );

  if (next === undefined || next === previous) {
    return;
  }

  if (shouldEmitLessonStarted(previous)) {
    recordLearningEvent({ eventType: "LESSON_STARTED", conceptId, payload: { source: "youtube" } });
  }

  const milestone = crossedMilestone(previous?.video?.id === checkpoint.videoId ? previous.watchedPercent : 0, next.watchedPercent);

  if (milestone !== null) {
    recordLearningEvent({
      eventType: "VIDEO_MILESTONE",
      conceptId,
      payload: { percent: milestone, positionSeconds: Math.round(next.currentTime), durationSeconds: Math.round(next.duration) },
    });
  }

  all.set(conceptId, next);
  lastConceptId = conceptId;
  notifyVideo(conceptId);

  if (previous?.status !== next.status) {
    publish();
    writeNow();

    if (next.status === "COMPLETED") {
      if (!checkAndCelebrateCourseCompletion(wasAllCompleted)) {
        triggerLessonConfetti();
      }
    }

    return;
  }

  scheduleWrite();
}

// Where a YouTube lesson resumes, and what it already covered of THAT video.
export function recordYouTubePosition(
  conceptId: string,
  videoId: string,
  position: number,
  duration: number,
): void {
  if (
    !isCurrentLessonId(conceptId) ||
    !isVideoId(videoId) ||
    !isFiniteNumber(position) ||
    !isFiniteNumber(duration) ||
    duration <= 0
  ) {
    return;
  }

  getYouTubeResumeRecords().set(conceptId, {
    videoId,
    position: Math.min(Math.max(position, 0), duration),
    duration,
  });
  writeYouTubeResumeRecords();
}

export function getYouTubeResume(conceptId: string, videoId: string): number {
  const progress = getRecords().get(conceptId);

  if (progress?.status === "COMPLETED") {
    return 0;
  }

  const saved = getYouTubeResumeRecords().get(conceptId);

  if (saved?.videoId === videoId) {
    return saved.position > 0 && saved.position < saved.duration - 1
      ? Math.floor(saved.position)
      : 0;
  }

  return resumeSeconds(progress, videoId);
}

export const getYouTubeCoverage = (conceptId: string, videoId: string) => coverageOf(getRecords().get(conceptId), videoId);

export function calculatePercentage(done: number, total: number): number {
  if (total <= 0) {
    return 0;
  }

  return Math.round((done / total) * 10000) / 100;
}

function buildScopeForCourse(courseId: string, userId = String(getPlatformSession().userId)): ProgressScope {
  return {
    userId,
    courseId,
    key: `${userId}\u0000${courseId}`,
    progressStorageKey: scopedStorageKey(STORAGE_KEY, userId, courseId),
    youtubeStorageKey: scopedStorageKey(YOUTUBE_RESUME_STORAGE_KEY, userId, courseId),
  };
}

export function getCompletedLessonIdsForCourse(
  courseId: string,
  lessonIds?: readonly string[],
): ReadonlySet<string> {
  const effectiveLessonIds =
    lessonIds ??
    (courseId === DEFAULT_COURSE_ID && !Array.isArray(getStoredCourseOverride(DEFAULT_COURSE_ID)?.lessons)
      ? nativePathIds
      : getPathIds(courseId));
  if (effectiveLessonIds.length === 0) {
    return new Set();
  }

  const active = ensureScope();
  if (active.courseId === courseId) {
    const activeRecords = getRecords();
    return new Set(
      effectiveLessonIds.filter((id) => isLearned(activeRecords.get(id)?.status ?? "NOT_STARTED")),
    );
  }

  const targetScope = buildScopeForCourse(courseId, active.userId);
  const acceptedSet = new Set(effectiveLessonIds);
  const stored = readStoredRecordsOnly(targetScope, acceptedSet)?.loaded ?? seedRecords(targetScope);

  return new Set(
    effectiveLessonIds.filter((id) => isLearned(stored.get(id)?.status ?? "NOT_STARTED")),
  );
}

export function withDynamicProgress(course: Course): Course {
  const hasExplicitLessons = Array.isArray(course.lessons);
  const isDefaultWithoutLessonOverride =
    course.id === DEFAULT_COURSE_ID && !hasExplicitLessons;
  const lessonIds = isDefaultWithoutLessonOverride
    ? nativePathIds
    : (course.lessons ?? []).map((lesson) => lesson.id);
  const modulesCount = isDefaultWithoutLessonOverride && !Array.isArray(course.modules)
    ? (generatedAreas.length || course.modulesCount)
    : (course.modules?.length ?? course.modulesCount ?? 0);
  const lessonsCount = lessonIds.length;
  const isAvailable =
    isDefaultWithoutLessonOverride
      ? course.learningPathStatus !== "COMING_SOON"
      : lessonsCount > 0;

  if (!isAvailable || lessonsCount === 0) {
    return {
      ...course,
      modulesCount,
      lessonsCount: 0,
      progress: 0,
    };
  }

  const completed = getCompletedLessonIdsForCourse(course.id, lessonIds);
  return {
    ...course,
    modulesCount,
    lessonsCount,
    progress: calculatePercentage(completed.size, lessonsCount),
  };
}

// The current concept is the one being watched, otherwise the first of the path
// not completed yet. The next one is the first not completed after it.
export function getProgressSnapshot(): ProgressSnapshot {
  const scope = ensureScope();

  if (snapshot) {
    return snapshot;
  }

  const all = getRecords();
  const pathIds = getPathIds(scope.courseId);
  const statusById = new Map<string, ConceptStatus>(
    pathIds.map((id) => [id, all.get(id)?.status ?? "NOT_STARTED"]),
  );
  const completedIds = new Set(
    pathIds.filter((id) => isLearned(statusById.get(id) ?? "NOT_STARTED")),
  );
  const pending = pathIds.filter((id) => !completedIds.has(id));
  const currentConceptId =
    lastConceptId !== null && statusById.get(lastConceptId) === "IN_PROGRESS"
      ? lastConceptId
      : (pending[0] ?? null);
  const afterCurrent =
    currentConceptId === null ? 0 : pathIds.indexOf(currentConceptId) + 1;

  snapshot = {
    userId: scope.userId,
    courseId: scope.courseId,
    revision,
    statusById,
    completedIds,
    currentConceptId,
    recommendedConceptId: pending[0] ?? null,
    nextConceptId:
      pathIds.slice(afterCurrent).find((id) => !completedIds.has(id)) ?? null,
  };

  return snapshot;
}

export function getConceptStatus(
  conceptId: string,
  { statusById }: ProgressSnapshot = getProgressSnapshot(),
): ConceptStatus {
  return statusById.get(conceptId) ?? "NOT_STARTED";
}

// Inicia uma aula (status IN_PROGRESS) e dispara atualização de estado local e telemetria.
export function startLesson(conceptId: string): void {
  if (!isCurrentLessonId(conceptId)) {
    return;
  }

  const all = getRecords();
  const previous = all.get(conceptId);
  const now = new Date().toISOString();

  if (previous && previous.status === "COMPLETED") {
    lastConceptId = conceptId;
    return;
  }

  const startedAt = previous?.startedAt ?? now;

  all.set(
    conceptId,
    withDates(
      {
        currentTime: previous?.currentTime ?? 0,
        duration: previous?.duration ?? 0,
        watchedPercent: Math.max(previous?.watchedPercent ?? 0, 1),
        status: "IN_PROGRESS",
      },
      startedAt,
      undefined,
    ),
  );
  lastConceptId = conceptId;

  if (shouldEmitLessonStarted(previous)) {
    recordLearningEvent({ eventType: "LESSON_STARTED", conceptId, payload: { source: "start_lesson_cta" } });
  }

  writeNow();
  publish();
  notifyVideo(conceptId);
}

// Conclui uma aula (status COMPLETED), disparando a atualização do estado e removendo o atalho da Sidebar.
export type LessonCompletionResult = "unchanged" | "lesson-completed" | "course-completed";

export function completeLesson(conceptId: string): LessonCompletionResult {
  if (!isCurrentLessonId(conceptId)) {
    return "unchanged";
  }

  const all = getRecords();
  const previous = all.get(conceptId);
  const pathIds = getPathIds();

  if (!shouldEmitLessonCompleted(previous)) {
    return "unchanged";
  }

  const wasAllCompleted =
    pathIds.length > 0 &&
    pathIds.every((id) => isLearned(all.get(id)?.status ?? "NOT_STARTED"));
  const now = new Date().toISOString();

  all.set(
    conceptId,
    withDates(
      {
        currentTime: previous?.duration ?? 0,
        duration: previous?.duration ?? 0,
        watchedPercent: 100,
        status: "COMPLETED",
      },
      previous?.startedAt ?? now,
      now,
    ),
  );

  recordLearningEvent({
    eventType: "VIDEO_MILESTONE",
    conceptId,
    payload: { percent: 100 },
  });

  if (lastConceptId === conceptId) {
    lastConceptId = null;
  }

  writeNow();
  publish();
  notifyVideo(conceptId);
  const courseCompleted = checkAndCelebrateCourseCompletion(wasAllCompleted);

  if (!courseCompleted) {
    triggerLessonConfetti();
  }

  return courseCompleted ? "course-completed" : "lesson-completed";
}
