import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "hybrid";
process.env.VITE_STORAGE_API_URL = "http://analytics-test.invalid";

const storage = new Map([["devlife.owner.v1", "local"]]);
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  setTimeout,
  clearTimeout,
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
const { concepts } = await vite.ssrLoadModule("/src/services/generatedData.ts");
const { getCorporateAnalytics } = await vite.ssrLoadModule(
  "/src/services/corporateAnalyticsService.ts",
);
const maturity = await vite.ssrLoadModule("/src/services/maturityAnalyticsService.ts");
const platformSession = await vite.ssrLoadModule("/src/platform/identity/session.ts");
platformSession.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});

test.after(() => vite.close());

test("analytics keeps local lesson metrics when the Event Store returns 401", async () => {
  const activeConcept = concepts[0];
  assert.ok(activeConcept);
  storage.set(
    "devlife.progress.v2",
    JSON.stringify({
      version: 2,
      concepts: {
        [activeConcept.id]: {
          currentTime: 10,
          duration: 100,
          watchedPercent: 10,
          status: "IN_PROGRESS",
        },
      },
      lastConceptId: activeConcept.id,
      updatedAt: new Date().toISOString(),
    }),
  );
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }),
  });
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);

  try {
    const analytics = await getCorporateAnalytics();

    assert.equal(analytics.focusSeconds, 0);
    assert.equal(analytics.focusAvailable, false);
    assert.equal(analytics.videoSeconds, 10);
    assert.equal(analytics.inProgressLessons, 1);
    assert.equal(analytics.inProgressLessonList[0]?.id, activeConcept.id);
    assert.equal(analytics.totalLessons, concepts.length);
    const overview = maturity.buildMaturityOverview({
      lessons: { completed: analytics.completedLessons, total: analytics.totalLessons },
      exercises: { correct: 0, total: 0 },
      focusSeconds: analytics.focusSeconds,
      playbook: { unlocked: 0, total: 0 },
      governance: null,
      streakDays: 0,
    });
    assert.equal(overview.lessons.done, analytics.completedLessons);
    assert.equal(overview.lessons.total, analytics.totalLessons);
    assert.equal(overview.focusSeconds, analytics.focusSeconds);
    assert.equal(
      analytics.modules.reduce((total, module) => total + module.total, 0),
      concepts.length,
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});
