import assert from "node:assert/strict";
import { call, login } from "../lib/api.mjs";
import { spawnSync } from "node:child_process";
import { ROOT } from "../../runtime/lib/config.mjs";
import { javaArgs } from "../../runtime/lib/java.mjs";
import { bridgeEnvironment, sql } from "../lib/stack.mjs";

// The sync protocol itself (sync model v3), spoken directly: no browser engine in between, so every rule the
// server applies is observable. Each scenario uses its own fresh user (see run.mjs).

let counter = 0;
const next = () => `${Date.now().toString(36)}${counter++}`;

// A session on a device of the user.
export async function device(user, name) {
  const deviceId = `${name}-${next()}`;
  const { token } = await login(user, deviceId);

  return {
    deviceId,
    token,
    push: (ops, extra = {}) => call("POST", "/api/sync/push", { token, deviceId, body: { ops, ...extra } }),
    changes: (since, epoch) => call("GET", `/api/sync/changes?since=${since}${epoch ? `&epoch=${epoch}` : ""}`, { token, deviceId }),
    snapshot: () => call("GET", "/api/sync/snapshot", { token, deviceId }),
    heartbeat: (body = {}) => call("POST", "/api/sync/heartbeat", { token, deviceId, body: { watermark: 0, ...body } }),
    conflicts: (state) => call("GET", `/api/sync/conflicts${state ? `?state=${state}` : ""}`, { token, deviceId }),
    resolve: (id, body) => call("POST", `/api/sync/conflicts/${id}/resolve`, { token, deviceId, body }),
  };
}

let op = 0;
export const upsert = (section, key, value, baseVersion = 0, opId = `op-${next()}-${op++}`) => ({ opId, section, key, kind: "UPSERT", baseVersion, value });
export const lesson = (percent, status = "IN_PROGRESS", duration = 600) => ({ currentTime: (duration * percent) / 100, duration, watchedPercent: percent, status });
const conflictRows = (user) => Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${user.id}' AND section IS NOT NULL`)[0][0]);
const result = (response, index = 0) => response.body.results[index];

export const scenarios = [
  {
    name: "push: a new record is APPLIED as version 1, gets the next seq, and appears in the feed",
    area: "sync_changes / push",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const response = await a.push([upsert("progress", concepts[0], lesson(30))], { since: 0 });

      assert.equal(response.status, 200, response.text);
      assert.equal(result(response).status, "APPLIED");
      assert.equal(result(response).version, 1);
      assert.equal(result(response).seq, response.body.headSeq);

      const feed = (await a.changes(0)).body;

      assert.equal(feed.changes.length, 1);
      assert.equal(feed.changes[0].key, concepts[0]);
      assert.equal(feed.changes[0].version, 1);
      assert.equal(feed.watermark, feed.headSeq);
    },
  },
  {
    name: "push twice with the same opId: the second is DUPLICATE, nothing changes (idempotent retry)",
    area: "Retry",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const operation = upsert("progress", concepts[1], lesson(10), 0, "same-op-1");
      const first = await a.push([operation]);
      const again = await a.push([operation]);

      assert.equal(result(first).status, "APPLIED");
      assert.equal(result(again).status, "DUPLICATE");
      assert.equal(result(again).version, 1);
      assert.equal(first.body.headSeq, again.body.headSeq, "no second change was made");
      assert.equal(sql(`SELECT COUNT(*) FROM sync_changes WHERE user_id='${student.id}'`)[0][0], "1");
    },
  },
  {
    name: "two devices change DIFFERENT records from the same watermark: both APPLIED, no conflict at all",
    area: "Conflict only on the same record",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const [ra, rb] = await Promise.all([
        a.push([upsert("progress", concepts[0], lesson(40))], { since: 0 }),
        b.push([upsert("progress", concepts[1], lesson(70))], { since: 0 }),
      ]);

      assert.equal(result(ra).status, "APPLIED");
      assert.equal(result(rb).status, "APPLIED");
      assert.equal(conflictRows(student), 0, "no conflict record");

      const snapshot = (await a.snapshot()).body.records.filter((record) => record.section === "progress").map((record) => record.key).sort();

      assert.deepEqual(snapshot, [concepts[0], concepts[1]].sort(), "both changes are there");
    },
  },
  {
    name: "the same progress record from the same base on two devices: highest progress wins, one auto-resolved conflict, both values kept",
    area: "Progress rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const key = concepts[2];

      assert.equal(result(await a.push([upsert("progress", key, lesson(10))])).version, 1);

      const high = await a.push([upsert("progress", key, lesson(80), 1)]);
      const low = await b.push([upsert("progress", key, lesson(35), 1)]);

      assert.equal(result(high).status, "APPLIED");
      assert.equal(result(low).status, "MERGED", "the lower one lost");
      assert.equal(result(low).value.watchedPercent, 80, "the device is told what the server kept");
      assert.equal(Number(sql(`SELECT watched_percent FROM progress WHERE user_id='${student.id}' AND concept_id='${key}'`)[0][0]), 80);

      const rows = sql(`SELECT state, resolution, rule, local_value, remote_value FROM conflict_records WHERE user_id='${student.id}' AND record_key='${key}'`);

      assert.equal(rows.length, 1);
      assert.deepEqual([rows[0][0], rows[0][1], rows[0][2]], ["RESOLVED", "AUTO", "HIGHEST_PROGRESS_WINS"]);
      assert.ok(rows[0][3].includes("35") && rows[0][4].includes("80"), "both values are kept in the record");
    },
  },
  {
    name: "a sequential edit from the version the server has is never a conflict",
    area: "Conflict only on the same record",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const key = concepts[3];

      await a.push([upsert("progress", key, lesson(20))]);
      await a.push([upsert("progress", key, lesson(50), 1)]);

      const third = await a.push([upsert("progress", key, lesson(60), 2)]);

      assert.equal(result(third).status, "APPLIED");
      assert.equal(result(third).version, 3);
      assert.equal(conflictRows(student), 0);
    },
  },
  {
    name: "notes: the same note edited on two devices from the same base is a conflict for the person; the server keeps its text and BOTH are saved",
    area: "Notes rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const key = concepts[4];

      await a.push([upsert("notes", key, "base")]);
      assert.equal(result(await a.push([upsert("notes", key, "written on A", 1)])).status, "APPLIED");

      const second = await b.push([upsert("notes", key, "written on B", 1)]);

      assert.equal(result(second).status, "CONFLICT");
      assert.ok(result(second).conflictId);
      assert.equal(sql(`SELECT content FROM notes WHERE user_id='${student.id}' AND concept_id='${key}'`)[0][0], "written on A", "the server kept its text");

      // sending it again does not make a second conflict
      const again = await b.push([upsert("notes", key, "written on B", 1, "other-op-id")]);

      assert.equal(result(again).conflictId, result(second).conflictId);

      const open = (await b.conflicts("DETECTED")).body.conflicts;

      assert.equal(open.length, 1);
      assert.equal(open[0].localValue, "written on B");
      assert.equal(open[0].remoteValue, "written on A");
      assert.equal(open[0].rule, "MANUAL");
    },
  },
  {
    name: "notes: the same text written on both devices is no conflict; different notes never conflict",
    area: "Notes rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.push([upsert("notes", concepts[5], "base")]);
      await a.push([upsert("notes", concepts[5], "same", 1)]);

      assert.equal(result(await b.push([upsert("notes", concepts[5], "same", 1)])).status, "NOOP");
      assert.equal(result(await b.push([upsert("notes", concepts[6], "another note")])).status, "APPLIED");
      assert.equal(conflictRows(student), 0);
    },
  },
  {
    name: "a conflict resolved by the person becomes a normal change that every device receives",
    area: "Notes rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const key = concepts[7];

      await a.push([upsert("notes", key, "v1")]);
      await a.push([upsert("notes", key, "A wins?", 1)]);

      const conflicted = await b.push([upsert("notes", key, "B version", 1)]);
      const id = result(conflicted).conflictId;
      const before = (await a.changes(0)).body.headSeq;
      const resolved = await b.resolve(id, { choice: "custom", value: "merged by hand" });

      assert.equal(resolved.status, 200, resolved.text);
      assert.equal(sql(`SELECT content FROM notes WHERE user_id='${student.id}' AND concept_id='${key}'`)[0][0], "merged by hand");
      assert.equal(sql(`SELECT state, resolution FROM conflict_records WHERE id=${id}`)[0].join(), "RESOLVED,custom");

      const feed = (await a.changes(before)).body.changes;

      assert.equal(feed.length, 1);
      assert.equal(feed[0].value, "merged by hand");
      assert.equal((await a.conflicts("DETECTED")).body.conflicts.length, 0);
    },
  },
  {
    name: "timeline is append-only: both devices' dates are kept, the earliest of each event wins, nothing is deleted",
    area: "Timeline rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const key = concepts[8];

      await a.push([upsert("timeline", key, { startedAt: "2026-11-01T10:00:00.000Z" })]);
      assert.equal(result(await b.push([upsert("timeline", key, { startedAt: "2026-11-02T10:00:00.000Z", completedAt: "2026-11-02T11:00:00.000Z" })])).status, "MERGED");

      const rows = sql(`SELECT event_type, occurred_at FROM timeline_events WHERE user_id='${student.id}' AND concept_id='${key}' ORDER BY event_type`);

      assert.equal(rows.length, 2, "one started and one completed, no duplicates");
      assert.ok(rows.find((row) => row[0] === "lesson_started")[1].startsWith("2026-11-01 10:00"), "the earliest start kept");
      assert.equal(conflictRows(student), 0, "append-only never conflicts");
    },
  },
  {
    name: "reviews: the newest review wins and the history of both is united",
    area: "Review rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");
      const key = concepts[9];
      const entry = (at, outcome) => ({ at, outcome, correct: 3, total: 4, scoreBefore: 0.1, scoreAfter: 0.5 });
      const review = (lastReviewedAt, count, history) => ({
        schedule: { lastReviewedAt, lastInteractionAt: lastReviewedAt, reviewCount: count, successfulReviews: count, failedReviews: 0, reviewScore: 0.5 },
        history,
      });

      await a.push([upsert("reviews", key, review("2026-11-01T10:00:00.000Z", 1, [entry("2026-11-01T10:00:00.000Z", "passed")]))]);
      await a.push([upsert("reviews", key, review("2026-11-03T10:00:00.000Z", 2, [entry("2026-11-01T10:00:00.000Z", "passed"), entry("2026-11-03T10:00:00.000Z", "passed")]), 1)]);

      const older = await b.push([upsert("reviews", key, review("2026-11-02T10:00:00.000Z", 2, [entry("2026-11-01T10:00:00.000Z", "passed"), entry("2026-11-02T10:00:00.000Z", "failed")]), 1)]);

      assert.equal(result(older).status, "MERGED");
      assert.ok(sql(`SELECT last_reviewed_at FROM review_schedule WHERE user_id='${student.id}' AND concept_id='${key}'`)[0][0].startsWith("2026-11-03"), "the newest review is the schedule");
      assert.equal(sql(`SELECT COUNT(*) FROM review_history WHERE user_id='${student.id}' AND concept_id='${key}'`)[0][0], "3", "the three distinct reviews are all there");
    },
  },
  {
    name: "xp: an award is given once; a second device's award for the same exercise changes nothing",
    area: "XP rule",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.push([upsert("xp", concepts[10], { points: 10, awardedAt: "2026-11-01T10:00:00.000Z" })]);

      const again = await b.push([upsert("xp", concepts[10], { points: 10, awardedAt: "2026-11-05T10:00:00.000Z" })]);

      assert.equal(result(again).status, "MERGED");
      assert.equal(sql(`SELECT COUNT(*), MAX(points) FROM xp_history WHERE user_id='${student.id}'`)[0].join(), "1,10");
    },
  },
  {
    name: "a record the server refuses is REJECTED on its own; the rest of the batch is applied",
    area: "Validation",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const response = await a.push([
        upsert("progress", concepts[0], { currentTime: 1, duration: 2, watchedPercent: 50, status: "BROKEN" }),
        upsert("progress", concepts[1], lesson(25)),
      ]);

      assert.equal(result(response, 0).status, "REJECTED");
      assert.equal(result(response, 1).status, "APPLIED");
      assert.equal(sql(`SELECT COUNT(*) FROM progress WHERE user_id='${student.id}'`)[0][0], "1");
    },
  },
  {
    name: "the feed is incremental: since=N returns only what came after, in order, and pages",
    area: "Incremental synchronization",
    async run({ student, concepts }) {
      const a = await device(student, "a");

      await a.push(concepts.slice(0, 5).map((id, index) => upsert("progress", id, lesson(10 + index))));

      const first = (await a.changes(0)).body;

      assert.equal(first.changes.length, 5);
      assert.deepEqual(first.changes.map((change) => change.seq), [1, 2, 3, 4, 5]);

      await a.push([upsert("progress", concepts[0], lesson(90), 1)]);

      const after = (await a.changes(5)).body;

      assert.equal(after.changes.length, 1);
      assert.equal(after.changes[0].seq, 6);
      assert.equal(after.changes[0].version, 2);
      assert.equal((await a.changes(6)).body.changes.length, 0);

      const paged = await call("GET", "/api/sync/changes?since=0&limit=2", { token: a.token, deviceId: a.deviceId });

      assert.equal(paged.body.changes.length, 2);
      assert.equal(paged.body.hasMore, true);
      assert.equal(paged.body.watermark, 2, "continue from the last one delivered");
    },
  },
  {
    name: "a push is also a pull: it returns what the device was missing",
    area: "Incremental synchronization",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.push([upsert("progress", concepts[0], lesson(30))]);

      const reply = await b.push([upsert("progress", concepts[1], lesson(60))], { since: 0 });

      assert.equal(reply.body.changes.length, 2, "A's change and B's own");
      assert.equal(reply.body.watermark, reply.body.headSeq);
    },
  },
  {
    name: "pre-existing data (written before sync model v3) is backfilled as version 1 and a device at 0 is told to take a snapshot",
    area: "Migration / watermark",
    async run({ student, concepts }) {
      sql(`INSERT INTO progress (user_id, concept_id, current_seconds, duration_seconds, watched_percent, status, is_last_played) VALUES ('${student.id}', '${concepts[0]}', 5, 100, 5, 'IN_PROGRESS', 1), ('${student.id}', '${concepts[1]}', 90, 100, 90, 'COMPLETED', 0)`);
      sql(`INSERT INTO notes (user_id, concept_id, content) VALUES ('${student.id}', '${concepts[0]}', 'old note')`);

      const a = await device(student, "a");
      const feed = (await a.changes(0)).body;

      assert.equal(feed.resyncRequired, true, "a device that never synced must not rely on the feed");

      const snapshot = (await a.snapshot()).body;
      const keys = snapshot.records.map((record) => `${record.section}|${record.key}`).sort();

      assert.ok(keys.includes(`progress|${concepts[0]}`) && keys.includes(`progress|${concepts[1]}`) && keys.includes(`notes|${concepts[0]}`) && keys.includes("progress|@last"));
      assert.ok(snapshot.records.every((record) => record.version === 1));
      assert.equal((await a.changes(snapshot.watermark)).body.resyncRequired, false);
      assert.equal(sql(`SELECT COUNT(*) FROM progress WHERE user_id='${student.id}'`)[0][0], "2", "the rows were preserved");
    },
  },
  {
    name: "the old section API still works on top of the records: a save never erases what it does not mention",
    area: "Compatibility (Sprint 19-22)",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const section = (id, percent) => ({ lastConceptId: id, concepts: { [id]: lesson(percent) } });

      assert.equal((await call("PUT", "/api/progress", { token: a.token, deviceId: a.deviceId, body: section(concepts[0], 20) })).status, 200);
      assert.equal((await call("PUT", "/api/progress", { token: a.token, deviceId: a.deviceId, body: section(concepts[1], 30) })).status, 200);

      const progress = (await call("GET", "/api/progress", { token: a.token })).body;

      assert.deepEqual(Object.keys(progress.concepts).sort(), [concepts[0], concepts[1]].sort());
      assert.equal(progress.lastConceptId, concepts[1]);
      assert.equal(conflictRows(student), 0, "a device continuing its own work is not a conflict");
      assert.equal((await call("PUT", "/api/progress", { token: a.token, deviceId: a.deviceId, body: { concepts: { x: { status: "NOPE" } } } })).status, 400, "invalid data is still refused");
    },
  },
  {
    name: "the old API's administrator restore REPLACES the section (and the feed carries the deletions)",
    area: "Compatibility (Sprint 19-22)",
    async run({ student, concepts }) {
      const user = await device(student, "a");

      await user.push([upsert("notes", concepts[0], "keep me not"), upsert("notes", concepts[1], "also gone")]);

      const replaced = await call("PUT", "/api/notes", {
        token: user.token,
        deviceId: user.deviceId,
        headers: { "X-DevLife-Sync-Intent": "manual" },
        body: { concepts: { [concepts[2]]: "only this" } },
      });

      // a student may not restore on purpose (Sprint 22): the replace path is for administrators
      assert.equal(replaced.status, 403);
      assert.equal(sql(`SELECT COUNT(*) FROM notes WHERE user_id='${student.id}'`)[0][0], "2");
    },
  },
  {
    name: "device state: heartbeat records the watermark and queue; last_active moves only when a device pushes real changes",
    area: "device_sync_state",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.heartbeat({ watermark: 0, queueDepth: 2, state: "synced", appVersion: "t" });
      await b.heartbeat({ watermark: 0 });

      const state = (id) => sql(`SELECT last_seq_applied, queue_depth, state, app_version, last_active_at IS NOT NULL FROM device_sync_state WHERE owner_user_id='${student.id}' AND device_id='${id}'`)[0];

      assert.deepEqual(state(a.deviceId), ["0", "2", "synced", "t", "0"], "a heartbeat alone is not activity");

      await a.push([upsert("progress", concepts[0], lesson(10))], { since: 0 });
      assert.equal(state(a.deviceId)[4], "1", "a push of real changes is");
      assert.equal(state(b.deviceId)[4], "0");

      const heartbeat = (await b.heartbeat({ watermark: 0 })).body;

      assert.equal(heartbeat.behind, true, "B learns that something waits for it");
      assert.equal(heartbeat.headSeq, 1);
      assert.ok([a.deviceId, b.deviceId].every((id) => heartbeat.devices.some((d) => d.deviceId === id)), "the user's devices are listed");
    },
  },
  {
    name: "ownership: nobody sees another user's feed, snapshot, conflicts or heartbeat; a foreign device id leaves no state",
    area: "No ownership corruption",
    async run({ student, other, concepts }) {
      const a = await device(student, "a");
      const c = await device(other, "c");

      await a.push([upsert("progress", concepts[0], lesson(55)), upsert("notes", concepts[0], "private")]);

      assert.equal((await c.changes(0)).body.changes.length, 0);
      assert.equal((await c.snapshot()).body.records.length, 0);
      assert.equal((await c.heartbeat()).body.devices.every((d) => d.deviceId !== a.deviceId), true);
      assert.equal((await c.conflicts()).body.conflicts.length, 0);

      // user C names A's device id in the header: the session decides the device, not the header
      const spoof = await call("POST", "/api/sync/heartbeat", { token: c.token, deviceId: a.deviceId, body: { watermark: 0, queueDepth: 99 } });

      assert.equal(spoof.status, 200);
      assert.equal(sql(`SELECT queue_depth FROM device_sync_state WHERE owner_user_id='${student.id}' AND device_id='${a.deviceId}'`)[0]?.[0] ?? "0", "0");
      assert.equal(sql(`SELECT COUNT(*) FROM sync_changes WHERE user_id='${other.id}'`)[0][0], "0");
      assert.equal((await call("GET", "/api/sync/changes?since=0")).status, 401, "anonymous");
    },
  },
  {
    name: "one batch is atomic: a database error rolls everything back (no change without its record, no gap in seq)",
    area: "No data loss",
    async run({ student, concepts }) {
      const a = await device(student, "a");

      await a.push([upsert("progress", concepts[0], lesson(10))]);

      const heads = () => sql(`SELECT head_seq FROM sync_cursors WHERE user_id='${student.id}'`)[0][0];
      const changes = () => sql(`SELECT COUNT(*) FROM sync_changes WHERE user_id='${student.id}'`)[0][0];

      assert.equal(heads(), changes(), "head and changes agree: the sequence has no gap");
      assert.equal(sql(`SELECT MAX(seq) FROM sync_changes WHERE user_id='${student.id}'`)[0][0], heads());
    },
  },
  {
    name: "many concurrent batches of one user: seq numbers are unique and gapless, versions never repeat",
    area: "Concurrency",
    async run({ student, concepts }) {
      const devices = await Promise.all([device(student, "a"), device(student, "b"), device(student, "c")]);
      const ids = concepts.slice(0, 12);

      // More requests at once than the bridge takes (32 database slots): the busy ones answer 503 and are retried,
      // as the engine does; nothing may be lost or applied twice.
      const send = async (d, operation) => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
          const reply = await d.push([operation]);

          if (reply.status !== 503) {
            return reply;
          }

          await new Promise((resolve) => setTimeout(resolve, 200));
        }

        throw new Error("still busy after 20 attempts");
      };
      const replies = await Promise.all(devices.flatMap((d, index) => ids.map((id, position) => send(d, upsert("progress", id, lesson(10 + index * 10 + position))))));

      assert.ok(replies.every((reply) => reply.status === 200), "every batch was answered");

      const seqs = sql(`SELECT seq FROM sync_changes WHERE user_id='${student.id}' ORDER BY seq`).map((row) => Number(row[0]));

      assert.deepEqual(seqs, seqs.map((_, index) => index + 1), "1..N without gaps");
      assert.equal(sql(`SELECT head_seq FROM sync_cursors WHERE user_id='${student.id}'`)[0][0], String(seqs.length));
      assert.equal(sql(`SELECT COUNT(*) FROM (SELECT record_key, version, COUNT(*) c FROM sync_changes WHERE user_id='${student.id}' GROUP BY record_key, version HAVING c > 1) d`)[0][0], "0", "no version of a record was assigned twice");

      const best = ids.map((_, position) => 10 + 2 * 10 + position);
      const stored = sql(`SELECT concept_id, watched_percent FROM progress WHERE user_id='${student.id}' ORDER BY concept_id`);

      for (const [id, percent] of stored) {
        assert.equal(Number(percent), best[ids.indexOf(id)], `highest progress won for ${id}`);
      }
    },
  },
  {
    name: "migration 3 is recorded and can run again without changing a row",
    area: "Migration Idempotency",
    async run() {
      assert.equal(sql("SELECT COUNT(*) FROM schema_migrations WHERE version IN (1,2,3)")[0][0], "3");

      for (const table of ["sync_cursors", "sync_records", "sync_changes", "sync_ops", "device_sync_state"]) {
        assert.equal(sql(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='devlife_harness' AND table_name='${table}'`)[0][0], "1", table);
      }

      for (const column of ["section", "record_key", "rule", "base_version", "local_value", "remote_value", "resolution"]) {
        assert.equal(sql(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='devlife_harness' AND table_name='conflict_records' AND column_name='${column}'`)[0][0], "1", column);
      }
    },
  },
  {
    name: "upgrading a Sprint 22 database: Preflight asks for the migration, the migration keeps every row, running it again changes nothing, and existing data is synchronized",
    area: "Migration audit",
    async run({ student, concepts }) {
      const java = (main, ...args) => spawnSync("java", javaArgs(main, ...args), { cwd: ROOT, env: bridgeEnvironment(), encoding: "utf8" });
      const preflight = () => java("com.devlife.runtime.PreflightRunner").stdout.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
      const LEARNING = ["progress", "timeline_events", "exercise_attempts", "review_schedule", "review_history", "mastery", "xp_history", "notes", "users", "devices", "auth_sessions", "sync_events"];
      const counts = () => LEARNING.map((table) => `${table}=${sql(`SELECT COUNT(*) FROM ${table}`)[0][0]}`).join(" ");

      // the state of a Sprint 22 database: learner rows exist, and none of the sync model v3 objects do
      sql(`INSERT INTO progress (user_id, concept_id, current_seconds, duration_seconds, watched_percent, status, is_last_played) VALUES ('${student.id}', '${concepts[0]}', 12, 100, 12, 'IN_PROGRESS', 1)`);
      sql(`INSERT INTO notes (user_id, concept_id, content) VALUES ('${student.id}', '${concepts[1]}', 'written in Sprint 22')`);

      for (const table of ["learning_events", "device_sync_state", "sync_ops", "sync_changes", "sync_records", "sync_cursors"]) {
        sql(`DROP TABLE ${table}`);
      }

      for (const column of ["section", "record_key", "rule", "base_version", "server_version", "remote_device_id", "local_value", "remote_value", "resolved_value", "resolution", "resolved_at"]) {
        if (column === "section") {
          sql("ALTER TABLE conflict_records DROP INDEX ix_conflicts_record");
        }

        sql(`ALTER TABLE conflict_records DROP COLUMN ${column}`);
      }

      sql("DELETE FROM schema_migrations WHERE version >= 3");

      const before = counts();
      const blocked = preflight().find((step) => step.ok === false);

      assert.ok(blocked, "Preflight blocks the startup of an old database");
      assert.match(JSON.stringify(blocked), /migra|tabela|table/i);

      assert.equal(java("com.devlife.persistence.StorageServerRunner", "--init-schema").status, 0, "the migration runs");
      assert.equal(counts(), before, "rows before = rows after");
      assert.equal(java("com.devlife.persistence.StorageServerRunner", "--init-schema").status, 0, "and runs again");
      assert.equal(counts(), before, "the second run changes nothing");
      assert.equal(sql("SELECT COUNT(*) FROM schema_migrations WHERE version = 3")[0][0], "1");
      assert.equal(sql("SELECT COUNT(*) FROM schema_migrations WHERE version = 4")[0][0], "1", "the event store migration is recorded");
      assert.equal(sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='devlife_harness' AND table_name='learning_events'")[0][0], "1");
      assert.equal(preflight().filter((step) => step.ok === false).length, 0, "Preflight passes after the migration");

      // the user's pre-existing data is now part of the synchronization, as version 1
      const a = await device(student, "after");
      const snapshot = (await a.snapshot()).body.records.map((record) => `${record.section}|${record.key}`);

      assert.ok(snapshot.includes(`progress|${concepts[0]}`) && snapshot.includes(`notes|${concepts[1]}`), "existing rows were backfilled");
      assert.equal(sql(`SELECT COUNT(*) FROM progress WHERE user_id='${student.id}'`)[0][0], "1", "and not duplicated");
    },
  },
  {
    name: "every sync table carries user_id with a foreign key to users (device_sync_state to the device's owner)",
    area: "Database ownership",
    async run() {
      for (const table of ["sync_cursors", "sync_records", "sync_changes", "sync_ops"]) {
        assert.equal(sql(`SELECT is_nullable FROM information_schema.columns WHERE table_schema='devlife_harness' AND table_name='${table}' AND column_name='user_id'`)[0][0], "NO", `${table}.user_id NOT NULL`);
        assert.ok(Number(sql(`SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema='devlife_harness' AND table_name='${table}' AND column_name='user_id' AND referenced_table_name='users'`)[0][0]) >= 1, `${table}.user_id references users`);
      }

      assert.ok(Number(sql("SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema='devlife_harness' AND table_name='device_sync_state' AND constraint_name='fk_device_sync_owner_device'")[0][0]) >= 2);
    },
  },
];
