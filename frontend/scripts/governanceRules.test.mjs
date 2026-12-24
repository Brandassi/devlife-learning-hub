import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The rules of the governance records, ported from com.devlife.governance.GovernanceStore (docs/governance.md): the
// Firebase mode must decide exactly as the Java bridge does. Pure: no Firebase and no clock of its own.

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const rules = await vite.ssrLoadModule("/src/persistence/firestore/governanceRules.ts");
test.after(() => vite.close());

const { parseSync, planSync, applyPlan, replyBody, joinStreaks } = rules;
const NOW = Date.parse("2026-12-11T12:00:00.000Z");
const at = (minutes) => new Date(NOW - minutes * 60_000).toISOString();
const empty = () => ({ records: new Map(), tombstones: new Map(), streak: null });
const run = (state, channel, body) => {
  const plan = planSync(state, parseSync(channel, body, NOW), NOW);

  return { plan, state: applyPlan(state, plan) };
};
const audit = (contractId, minutes, attempts = 1) => ({ contractId, attempts, auditedAt: at(minutes) });

test("validation refuses what the bridge refuses, the whole sync at once", () => {
  const bad = (channel, body, pattern) => assert.throws(() => parseSync(channel, body, NOW), (error) => error.code === "INVALID_DATA" && pattern.test(error.message));

  bad("inbox", { decisions: [{ requestId: "a b", status: "APPROVED", decidedAt: at(1) }] }, /requestId/);
  bad("inbox", { decisions: [{ requestId: "a", status: "TALVEZ", decidedAt: at(1) }] }, /status/);
  bad("inbox", { decisions: [{ requestId: "a", status: "APPROVED", attempts: 0, decidedAt: at(1) }] }, /attempts/);
  bad("inbox", { decisions: [{ requestId: "a", status: "APPROVED", auditorNotes: Array(11).fill("x"), decidedAt: at(1) }] }, /auditorNotes/);
  bad("inbox", { decisions: [{ requestId: "a", status: "APPROVED", auditorNotes: ["x".repeat(501)], decidedAt: at(1) }] }, /auditor note/);
  bad("inbox", { decisions: [{ requestId: "a", status: "APPROVED", decidedAt: new Date(NOW + 11 * 60_000).toISOString() }] }, /future/);
  bad("inbox", { decisions: [{ requestId: "a", status: "APPROVED", decidedAt: "ontem" }] }, /ISO 8601/);
  bad("incidents", { resolutions: [{ incidentId: "i", selectedOption: "a", isCorrect: "sim", resolvedAt: at(1) }] }, /isCorrect/);
  bad("audits", { audits: [audit("c", 1), audit("c", 2)] }, /twice/);
  bad("audits", { audits: Array.from({ length: 101 }, (_, index) => audit(`c${index}`, 1)) }, /100/);
  bad("incidents", { streak: { currentStreak: 0, lastDateUtc: "2026-12-11" } }, /currentStreak/);
  bad("incidents", { streak: { currentStreak: 1, lastDateUtc: "2026-02-31" } }, /lastDateUtc/);
  bad("incidents", { streak: { currentStreak: 1, lastDateUtc: "2019-12-31" } }, /plausible/);
  bad("audits", "texto", /object/);

  // A moment a few minutes ahead is clock drift, not an error; a streak a day ahead is the same.
  assert.doesNotThrow(() => parseSync("audits", { audits: [{ contractId: "c", auditedAt: new Date(NOW + 5 * 60_000).toISOString() }] }, NOW));
  assert.doesNotThrow(() => parseSync("incidents", { streak: { currentStreak: 2, lastDateUtc: "2026-12-12" } }, NOW));
});

test("a record is replaced only by a copy that is not older, and sending the same batch twice changes nothing", () => {
  let { state } = run(empty(), "audits", { audits: [audit("c1", 30, 2)] });

  ({ state } = run(state, "audits", { audits: [audit("c1", 60, 9)] }));
  assert.equal(state.records.get("c1").values.attempts, 2, "an older copy is ignored");

  ({ state } = run(state, "audits", { audits: [audit("c1", 30, 3)] }));
  assert.equal(state.records.get("c1").values.attempts, 3, "the same moment is not older: it replaces");

  const again = run(state, "audits", { audits: [audit("c1", 30, 3)] });

  assert.equal(again.state.records.get("c1").values.attempts, 3);
  assert.equal(again.state.records.size, 1);

  ({ state } = run(again.state, "audits", { audits: [audit("c1", 5, 4)] }));
  assert.equal(state.records.get("c1").values.attempts, 4);
});

test("clearing deletes the copies that existed then and leaves a tombstone that keeps the older copy from coming back", () => {
  let { state } = run(empty(), "audits", { audits: [audit("c1", 40), audit("c2", 35)] });

  ({ state } = run(state, "audits", { remove: [{ id: "c1", removedAt: at(10) }] }));
  assert.deepEqual([...state.records.keys()], ["c2"]);
  assert.equal(state.tombstones.get("c1"), NOW - 10 * 60_000);

  ({ state } = run(state, "audits", { audits: [audit("c1", 40)] }));
  assert.deepEqual([...state.records.keys()], ["c2"], "an older copy of what was cleared stays cleared");

  ({ state } = run(state, "audits", { audits: [audit("c1", 1)] }));
  assert.deepEqual([...state.records.keys()].sort(), ["c1", "c2"], "a decision after the clearing is new");

  ({ state } = run(state, "audits", { remove: [{ id: "c2", removedAt: at(90) }] }));
  assert.ok(state.records.has("c2"), "a clearing older than the stored record does not delete it");

  ({ state } = run(state, "audits", { remove: ["c1"] }));
  assert.ok(!state.records.has("c1"), "an id alone is cleared at the server's own moment");
  assert.equal(state.tombstones.get("c1"), NOW);

  // Clearing again keeps the later moment; an earlier one never moves a tombstone back.
  ({ state } = run(state, "audits", { remove: [{ id: "c1", removedAt: at(500) }] }));
  assert.equal(state.tombstones.get("c1"), NOW);
});

test("a clearing and the same record in one sync are decided in order", () => {
  const { state } = run(empty(), "audits", { audits: [audit("c1", 1)], remove: [{ id: "c1", removedAt: at(5) }] });

  assert.ok(state.records.has("c1"), "the record is after the clearing");
});

test("the streak joins runs that overlap or touch and keeps the later run otherwise", () => {
  const run3 = { current: 3, lastDay: 100 };

  assert.deepEqual(joinStreaks(run3, { current: 2, lastDay: 100 }), run3, "a device that knows fewer days cannot shorten the run");
  assert.deepEqual(joinStreaks(run3, { current: 2, lastDay: 97 }), { current: 5, lastDay: 100 }, "touching runs are one run");
  assert.deepEqual(joinStreaks(run3, { current: 3, lastDay: 102 }), { current: 5, lastDay: 102 }, "overlapping runs are one run");
  assert.deepEqual(joinStreaks(run3, { current: 2, lastDay: 90 }), run3, "an earlier, separate run does not replace the later one");
  assert.deepEqual(joinStreaks(run3, { current: 1, lastDay: 110 }), { current: 1, lastDay: 110 }, "a later, separate run is the streak");
});

test("the reply has the bridge's shape, ordered by moment, with the tombstones and the streak", () => {
  let { state } = run(empty(), "incidents", {
    resolutions: [{ incidentId: "b", selectedOption: "x", isCorrect: false, attempts: 2, resolvedAt: at(10) }, { incidentId: "a", selectedOption: "y", isCorrect: true, resolvedAt: at(20) }],
    streak: { currentStreak: 2, lastDateUtc: "2026-12-11" },
    remove: [{ id: "z", removedAt: at(3) }],
  });
  const body = replyBody("incidents", "uid-1", state);

  assert.deepEqual(body.resolutions.map((item) => item.incidentId), ["a", "b"]);
  assert.deepEqual(body.resolutions[0], { incidentId: "a", selectedOption: "y", isCorrect: true, attempts: 1, resolvedAt: at(20) });
  assert.deepEqual(body.removed, [{ id: "z", removedAt: at(3) }]);
  assert.deepEqual([body.streak.currentStreak, body.streak.lastDateUtc, typeof body.streak.updatedAt], [2, "2026-12-11", "string"]);
  assert.equal(body.userId, "uid-1");

  ({ state } = run(empty(), "inbox", { decisions: [{ requestId: "r", status: "APPROVED", auditorNotes: ["ok"], decidedAt: at(1) }] }));
  assert.deepEqual(replyBody("inbox", "u", state).decisions, [{ requestId: "r", status: "APPROVED", attempts: 1, auditorNotes: ["ok"], decidedAt: at(1) }]);

  ({ state } = run(empty(), "activities", { activities: [{ id: "linter-run", observedAt: at(1) }] }));
  assert.deepEqual(replyBody("activities", "u", state).activities, [{ id: "linter-run", observedAt: at(1) }]);
  assert.equal("streak" in replyBody("audits", "u", state), false, "only the incidents carry a streak");
});
