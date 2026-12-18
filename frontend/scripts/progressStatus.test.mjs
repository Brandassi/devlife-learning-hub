import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map([
  ["devlife.owner.v1", "local"],
  [
    "devlife.progress.v2",
    JSON.stringify({ version: 2, concepts: {}, lastConceptId: null }),
  ],
]);
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  addEventListener() {},
};
globalThis.document = {
  addEventListener() {},
  visibilityState: "visible",
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const session = await vite.ssrLoadModule("/src/platform/identity/session.ts");
session.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});
const generated = await vite.ssrLoadModule("/src/services/generatedData.ts");
const { statusFromWatchedPercent } = await vite.ssrLoadModule(
  "/src/utils/status.ts",
);
const { getActiveLesson, getNextRecommendedLesson } = await vite.ssrLoadModule(
  "/src/utils/learningPath.ts",
);
const { crossedMilestone, fetchLearningFocusTotal } = await vite.ssrLoadModule(
  "/src/persistence/learningEventDispatcher.ts",
);

test.after(() => vite.close());

test("lesson progress transitions, completion fallback, and event guards are stable", () => {
  const [lesson] = generated.concepts;

  assert.ok(lesson, "the generated learning path has a first lesson");
  assert.equal(statusFromWatchedPercent(0), "NOT_STARTED");
  assert.equal(statusFromWatchedPercent(1), "IN_PROGRESS");
  assert.equal(statusFromWatchedPercent(97.99), "IN_PROGRESS");
  assert.equal(statusFromWatchedPercent(98), "COMPLETED");

  progress.recordVideoProgress(lesson.id, 0, 100);
  assert.equal(progress.getVideoProgress(lesson.id)?.status, "IN_PROGRESS");

  progress.recordVideoProgress(lesson.id, 98, 100);
  assert.equal(progress.getVideoProgress(lesson.id)?.status, "COMPLETED");
  assert.equal(progress.getVideoProgress(lesson.id)?.watchedPercent, 100);
  assert.equal(crossedMilestone(97, progress.getVideoProgress(lesson.id).watchedPercent), 100);

  progress.recordVideoProgress(lesson.id, 20, 100);
  assert.equal(progress.getVideoProgress(lesson.id)?.status, "COMPLETED");
  assert.equal(
    crossedMilestone(100, progress.getVideoProgress(lesson.id).watchedPercent),
    null,
  );

  assert.equal(progress.shouldEmitLessonStarted(undefined), true);
  assert.equal(
    progress.shouldEmitLessonStarted({
      currentTime: 0,
      duration: 100,
      watchedPercent: 0,
      status: "NOT_STARTED",
    }),
    true,
  );
  assert.equal(
    progress.shouldEmitLessonStarted({
      currentTime: 1,
      duration: 100,
      watchedPercent: 1,
      status: "IN_PROGRESS",
    }),
    false,
  );

  assert.equal(progress.shouldEmitLessonCompleted(undefined), true);
  assert.equal(
    progress.shouldEmitLessonCompleted({
      currentTime: 100,
      duration: 100,
      watchedPercent: 100,
      status: "COMPLETED",
    }),
    false,
  );
});

test("the next recommended lesson is the first non-completed lesson in path order", () => {
  const lessons = [
    { id: "first", status: "COMPLETED" },
    { id: "second", status: "IN_PROGRESS" },
    { id: "third", status: "NOT_STARTED" },
  ];

  assert.equal(getNextRecommendedLesson(lessons)?.id, "second");
  assert.equal(
    getNextRecommendedLesson(lessons.slice(0, 1)),
    null,
  );
});

test("the active lesson prioritizes the first in-progress lesson, then the first not-started lesson", () => {
  const lessons = [
    { id: "first", status: "NOT_STARTED" },
    { id: "second", status: "IN_PROGRESS" },
    { id: "third", status: "IN_PROGRESS" },
  ];

  assert.equal(getActiveLesson(lessons)?.id, "second");
  assert.equal(getActiveLesson(lessons.slice(0, 1))?.id, "first");
  assert.equal(getActiveLesson([{ id: "done", status: "COMPLETED" }]), null);
});

test("local storage mode reports zero because it has no event store", async () => {
  assert.equal(await fetchLearningFocusTotal(), 0);
});
