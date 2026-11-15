import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { parseBackup } = await vite.ssrLoadModule("/src/persistence/backupValidation.ts");

test.after(() => vite.close());

test("legacy gamification fields are ignored when importing backups", () => {
  const parsed = parseBackup(
    JSON.stringify({
      version: 1,
      createdAt: "2026-11-14T00:00:00.000Z",
      progress: { lastConceptId: null, concepts: {} },
      timeline: { lessons: [] },
      reviews: { history: {}, schedule: {} },
      practice: { results: {} },
      mastery: {
        snapshotAt: "2026-11-14T00:00:00.000Z",
        concepts: {
          c1: {
            percentage: 0,
            status: "NOT_STARTED",
            videoCompleted: false,
            practiceCorrect: 0,
            practiceTotal: 0,
            reviewPassed: 0,
            reviewTotal: 0,
            xpEarned: 90,
            xpAvailable: 100,
          },
        },
      },
      xp: { awards: { exercise1: { points: 90 } } },
      notes: { concepts: {} },
    }),
    { conceptIds: new Set(["c1"]) },
  );

  assert.equal(Object.hasOwn(parsed.backup, "xp"), false);
  assert.equal(Object.hasOwn(parsed.backup.mastery.concepts.c1, "xpEarned"), false);
  assert.equal(Object.hasOwn(parsed.backup.mastery.concepts.c1, "xpAvailable"), false);
  assert.equal(Object.hasOwn(parsed.summary, "xpAwards"), false);
  assert.equal(parsed.dropped.some(({ section }) => section === "xp"), false);
});
