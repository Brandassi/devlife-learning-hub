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

test("legacy review status and partial progress migrate to the three lesson statuses", () => {
  const parsed = parseBackup(
    JSON.stringify({
      version: 1,
      createdAt: "2026-11-14T00:00:00.000Z",
      progress: {
        lastConceptId: null,
        concepts: {
          completed: {
            currentTime: 40,
            duration: 100,
            watchedPercent: 40,
            status: "REVIEW_NEEDED",
          },
          partial: {
            currentTime: 10,
            duration: 100,
            watchedPercent: 10,
            status: "IN_PROGRESS",
          },
          empty: {
            currentTime: 0,
            duration: 100,
            watchedPercent: 0,
            status: "IN_PROGRESS",
          },
        },
      },
      timeline: { lessons: [] },
      reviews: { history: {}, schedule: {} },
      practice: { results: {} },
      mastery: { snapshotAt: "2026-11-14T00:00:00.000Z", concepts: {} },
      notes: { concepts: {} },
    }),
    { conceptIds: new Set(["completed", "partial", "empty"]) },
  );

  assert.deepEqual(
    Object.fromEntries(
      Object.entries(parsed.backup.progress.concepts).map(([id, record]) => [
        id,
        record.status,
      ]),
    ),
    {
      completed: "COMPLETED",
      partial: "IN_PROGRESS",
      empty: "NOT_STARTED",
    },
  );
});
