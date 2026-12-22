import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map([["devlife.owner.v1", "local"]]);
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const managerAnalytics = await vite.ssrLoadModule("/src/services/managerAnalytics.ts");
test.after(() => vite.close());

test("management metrics use the selected custom course lessons and modules", () => {
  const course = {
    id: "custom-manager-metrics-test",
    title: "Trilha customizada",
    category: "Backend",
    description: "Curso local",
    modulesCount: 1,
    lessonsCount: 2,
    modules: [{ id: "module-a", title: "Módulo de prática", order: 1, lessonIds: ["lesson-a", "lesson-b"] }],
    lessons: [
      { id: "lesson-a", title: "Aula concluída", order: 1, moduleId: "module-a", source: "youtube-playlist", videoUrl: "https://youtu.be/abcdefghijk" },
      { id: "lesson-b", title: "Aula em andamento", order: 2, moduleId: "module-a", source: "youtube-playlist", videoUrl: "https://youtu.be/lmnopqrstuv" },
    ],
  };
  const remote = {
    userId: "student-custom",
    lastConceptId: "lesson-b",
    concepts: {
      "lesson-a": { currentTime: 10, duration: 10, watchedPercent: 100, status: "COMPLETED" },
      "lesson-b": { currentTime: 3, duration: 10, watchedPercent: 30, status: "IN_PROGRESS" },
    },
    exerciseAttempts: {},
  };

  const metrics = managerAnalytics.computeStudentAnalytics(remote, false, course);

  assert.deepEqual(managerAnalytics.getCourseAnalyticsConceptIds(course), ["lesson-a", "lesson-b"]);
  assert.equal(metrics.available, true);
  assert.equal(metrics.completedLessons, 1);
  assert.equal(metrics.totalLessons, 2);
  assert.equal(metrics.progressPercent, 50);
  assert.equal(metrics.completedModules, 0);
  assert.equal(metrics.totalModules, 1);
  assert.equal(metrics.modules[0].title, "Módulo de prática");
  assert.equal(metrics.modules[0].completed, 1);
  assert.equal(metrics.modules[0].total, 2);
  assert.equal(metrics.currentLessonTitle, "Aula em andamento");
  assert.equal(metrics.currentLessonModule, "Módulo: Módulo de prática");
});

test("unavailable custom-course definitions are reported instead of falling back to Java metrics", () => {
  const metrics = managerAnalytics.computeStudentAnalytics(null, false, null);

  assert.equal(metrics.available, false);
  assert.equal(metrics.totalLessons, 0);
  assert.equal(metrics.totalModules, 0);
  assert.equal(metrics.progressPercent, 0);
  assert.doesNotMatch(JSON.stringify(metrics), /NaN|Infinity|-/);
});

test("missing remote progress is unavailable, not zero progress", () => {
  const course = {
    id: "course", title: "Curso", category: "Backend", description: "",
    modulesCount: 0, lessonsCount: 0, modules: [], lessons: [],
  };
  assert.equal(managerAnalytics.computeStudentAnalytics(null, false, course).available, false);
});
