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
const { BACKUP_VERSION } = await vite.ssrLoadModule("/src/persistence/schema.ts");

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

function validBackup(overrides = {}) {
  return {
    version: BACKUP_VERSION,
    createdAt: "2026-11-14T00:00:00.000Z",
    progress: { lastConceptId: "c1", concepts: { c1: {
      currentTime: 50, duration: 100, watchedPercent: 50, status: "IN_PROGRESS", injected: true,
    } } },
    timeline: { lessons: [{ conceptId: "c1", startedAt: "2026-11-13T00:00:00.000Z" }] },
    reviews: { history: {}, schedule: {} },
    practice: { results: {} },
    mastery: { snapshotAt: "2026-11-14T00:00:00.000Z", concepts: {} },
    notes: { concepts: { c1: "Anotação", unknown: "não importar" } },
    xp: { awards: { hidden: 100 } },
    ...overrides,
  };
}

test("valid backups are parsed and sanitized before they can be restored", () => {
  const parsed = parseBackup(JSON.stringify(validBackup()), {
    conceptIds: new Set(["c1"]),
  });

  assert.equal(parsed.backup.version, BACKUP_VERSION);
  assert.deepEqual(Object.keys(parsed.backup.progress.concepts.c1).sort(), [
    "currentTime", "duration", "status", "watchedPercent",
  ]);
  assert.deepEqual(parsed.backup.notes.concepts, { c1: "Anotação" });
  assert.equal(Object.hasOwn(parsed.backup, "xp"), false);
  assert.deepEqual(parsed.dropped.find(({ section }) => section === "notes"), {
    section: "notes", invalid: 0, unknown: 1,
  });
  assert.equal(parsed.summary.notes, 1);
});

test("empty, malformed JSON, unsupported versions and invalid structures are rejected with clear errors", () => {
  assert.throws(() => parseBackup(""), /está vazio/);
  assert.throws(() => parseBackup("  \n\t"), /está vazio/);
  assert.throws(() => parseBackup("{broken"), /JSON válido/);
  assert.throws(
    () => parseBackup(JSON.stringify(validBackup({ version: BACKUP_VERSION + 1 }))),
    /não é suportada/,
  );
  assert.throws(
    () => parseBackup(JSON.stringify(validBackup({ progress: [] }))),
    /seção "progress" não é um objeto/,
  );
});
