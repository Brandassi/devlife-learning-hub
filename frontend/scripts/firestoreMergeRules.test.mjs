import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The rules that settle two devices changing the same record, ported from com.devlife.sync.MergeRules (docs/sync.md):
// the Firebase mode must decide exactly as the Java bridge does. Pure: no Firebase, no clock.

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const rules = await vite.ssrLoadModule("/src/persistence/firestore/mergeRules.ts");
test.after(() => vite.close());

const { decide, same, REPLACE, UNKNOWN_BASE } = rules;
const lesson = (percent, status = "IN_PROGRESS", extra = {}) => ({ currentTime: percent, duration: 100, watchedPercent: percent, status, ...extra });

test("a first write, a sequential edit and a replacement are just applied", () => {
  const first = decide("progress", "a", null, false, 0, 0, lesson(10));

  assert.deepEqual([first.changed, first.conflict, first.manual, first.rule], [true, false, false, "NONE"]);
  assert.deepEqual(first.value, lesson(10));

  const sequential = decide("progress", "a", lesson(10), true, 3, 3, lesson(40));
  assert.deepEqual([sequential.changed, sequential.conflict, sequential.rule], [true, false, "NONE"]);

  const replaced = decide("progress", "a", lesson(90), true, 3, REPLACE, lesson(5));
  assert.deepEqual(replaced.value, lesson(5));
  assert.equal(replaced.conflict, false);

  const unchanged = decide("progress", "a", lesson(10), true, 3, 3, lesson(10));
  assert.equal(unchanged.changed, false);
});

test("progress: when concurrent, the highest progress wins field by field, and the status is the highest", () => {
  const ahead = decide("progress", "a", lesson(80), true, 5, 2, lesson(50, "COMPLETED"));

  assert.equal(ahead.rule, "HIGHEST_PROGRESS_WINS");
  assert.equal(ahead.value.watchedPercent, 80, "the position comes from the furthest record");
  assert.equal(ahead.value.status, "COMPLETED", "the status is the highest one");
  assert.equal(ahead.conflict, true);

  const behind = decide("progress", "a", lesson(30), true, 5, 2, lesson(70));
  assert.equal(behind.value.watchedPercent, 70);
  assert.equal(behind.changed, true);

  const tie = decide("progress", "a", lesson(50, "IN_PROGRESS"), true, 5, 2, lesson(50, "REVIEW_NEEDED"));
  assert.equal(tie.value.status, "REVIEW_NEEDED", "equal percent: the higher status leads");

  const lastLesson = decide("progress", "@last", { conceptId: "a" }, true, 5, 2, { conceptId: "b" });
  assert.deepEqual([lastLesson.value.conceptId, lastLesson.rule, lastLesson.conflict], ["b", "LAST_WRITER_WINS", false]);
});

test("timeline: append-only, the earliest date of each event is kept, and it never conflicts", () => {
  const merged = decide("timeline", "a", { startedAt: "2026-02-02T00:00:00Z", completedAt: "2026-03-03T00:00:00Z" }, true, 4, 1, { startedAt: "2026-01-01T00:00:00Z" });

  assert.deepEqual(merged.value, { startedAt: "2026-01-01T00:00:00Z", completedAt: "2026-03-03T00:00:00Z" });
  assert.deepEqual([merged.rule, merged.conflict], ["APPEND_ONLY", false]);
});

test("reviews: the newest review wins and the history is the union, in key order", () => {
  const entry = (at, outcome = "passed") => ({ at, outcome, correct: 1, total: 1, scoreBefore: 0, scoreAfter: 10 });
  const schedule = (when, count) => ({ lastReviewedAt: when, lastInteractionAt: when, reviewCount: count, successfulReviews: count, failedReviews: 0, reviewScore: 10 });
  const current = { schedule: schedule("2026-05-01T00:00:00Z", 2), history: [entry("2026-04-01T00:00:00Z"), entry("2026-05-01T00:00:00Z")] };
  const incoming = { schedule: schedule("2026-06-01T00:00:00Z", 3), history: [entry("2026-04-01T00:00:00Z"), entry("2026-06-01T00:00:00Z")] };
  const merged = decide("reviews", "a", current, true, 4, 1, incoming);

  assert.equal(merged.value.schedule.reviewCount, 3);
  assert.deepEqual(merged.value.history.map((item) => item.at), ["2026-04-01T00:00:00Z", "2026-05-01T00:00:00Z", "2026-06-01T00:00:00Z"]);
  assert.equal(merged.rule, "NEWEST_REVIEW_WINS");
  assert.equal(merged.conflict, true);

  const older = decide("reviews", "a", incoming, true, 4, 1, current);
  assert.equal(older.value.schedule.reviewCount, 3, "an older review does not replace a newer one");
  assert.equal(older.value.history.length, 3);

  const sequential = decide("reviews", "a", current, true, 4, 4, incoming);
  assert.equal(sequential.value.schedule.reviewCount, 3);
  assert.equal(sequential.conflict, false);
});

test("practice: the newest attempt wins and attempts is the larger count", () => {
  const result = (at, attempts, correct) => ({ correct, attempts, score: correct ? 10 : 0, lastAnswer: "x", lastAttemptAt: at });
  const merged = decide("practice", "e", result("2026-01-02T00:00:00Z", 2, true), true, 3, 1, result("2026-01-01T00:00:00Z", 5, false));

  assert.deepEqual([merged.value.correct, merged.value.attempts, merged.rule, merged.conflict], [true, 5, "NEWEST_ATTEMPT_WINS", true]);
  assert.equal(decide("practice", "e", result("2026-01-02T00:00:00Z", 2, true), true, 3, 3, result("2026-01-03T00:00:00Z", 3, false)).conflict, false);
});

test("notes: manual. Concurrent edits are a conflict the store does not settle; sequential ones are applied", () => {
  const concurrent = decide("notes", "a", "texto do servidor", true, 5, 2, "texto do aparelho");

  assert.deepEqual([concurrent.manual, concurrent.conflict, concurrent.changed, concurrent.rule], [true, true, false, "MANUAL"]);
  assert.equal(concurrent.value, "texto do servidor", "the stored text stays");

  assert.equal(decide("notes", "a", "texto", true, 5, 2, "texto").manual, false, "the same text on both sides is no conflict");
  assert.equal(decide("notes", "a", "texto", true, 5, 5, "novo").changed, true);

  const deletedThenEdited = decide("notes", "a", null, true, 6, 5, "editado");
  assert.deepEqual([deletedThenEdited.manual, deletedThenEdited.value], [true, null], "a deleted note edited elsewhere: a person decides");

  const deletedStale = decide("notes", "a", "texto", true, 6, 5, null);
  assert.equal(deletedStale.manual, true, "a note deleted from an old version while somebody edited it");

  const deleted = decide("notes", "a", "texto", true, 6, 6, null);
  assert.deepEqual([deleted.value, deleted.changed, deleted.manual], [null, true, false]);
});

test("only notes are deleted by a device, and only a replacement may delete anything", () => {
  const kept = decide("progress", "a", lesson(10), true, 3, 3, null);

  assert.deepEqual([kept.changed, kept.value], [false, lesson(10)]);
  assert.equal(decide("progress", "a", lesson(10), true, 3, REPLACE, null).changed, true);
  assert.equal(decide("notes", "gone", null, true, 3, 3, null).changed, false, "deleting what is already deleted");
});

test("a client that sends no version counts as concurrent when the record exists", () => {
  assert.equal(decide("notes", "a", "texto", true, 5, UNKNOWN_BASE, "outro").manual, true);
  assert.equal(decide("notes", "a", null, false, 0, UNKNOWN_BASE, "primeiro").changed, true);
});

test("sameness compares numbers by value and structures deeply", () => {
  assert.equal(same(10, 10.0), true);
  assert.equal(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(same({ a: 1 }, { a: 2 }), false);
  assert.equal(same([1, 2], [1, 2, 3]), false);
  assert.equal(same(null, undefined), true);
  assert.equal(same(null, 0), false);
  assert.equal(same("a", "a"), true);
});
