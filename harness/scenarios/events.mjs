import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../../runtime/lib/config.mjs";
import { javaArgs } from "../../runtime/lib/java.mjs";
import { call, login, registerStudent } from "../lib/api.mjs";
import { Device } from "../lib/device.mjs";
import { bridgeEnvironment, restartBridge, sql } from "../lib/stack.mjs";

// Sprint 26: the learning event store. Speaks the API directly, so every field of every answer is checked.

const now = () => new Date().toISOString();
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const ev = (eventType, conceptId, payload, extra = {}) => ({ id: randomUUID(), eventType, conceptId, occurredAt: now(), payload, ...extra });

const GOOD = {
  LESSON_STARTED: () => ev("LESSON_STARTED", "introducao", { source: "video" }),
  VIDEO_MILESTONE: () => ev("VIDEO_MILESTONE", "introducao", { percent: 50, positionSeconds: 300, durationSeconds: 600 }),
  EXERCISE_SUBMITTED: () => ev("EXERCISE_SUBMITTED", "introducao", { exerciseId: "ex-1", correct: true, score: 10, attempts: 1 }),
  REVIEW_PASSED: () => ev("REVIEW_PASSED", "introducao", { correct: 4, total: 5, scoreBefore: 0.4, scoreAfter: 0.7 }),
  REVIEW_FAILED: () => ev("REVIEW_FAILED", "introducao", { correct: 1, total: 5 }),
  NOTE_TAKEN: () => ev("NOTE_TAKEN", "introducao", { action: "created", length: 120 }),
  SESSION_FOCUS_TICK: () => ev("SESSION_FOCUS_TICK", null, { seconds: 30 }),
};

async function session(user, name) {
  const deviceId = `${name}-${randomUUID().slice(0, 8)}`;
  const { token } = await login(user, deviceId);

  return {
    deviceId,
    token,
    batch: (events, extra = {}) => call("POST", "/api/events/batch", { token, deviceId, body: events, ...extra }),
    summary: (query = "") => call("GET", `/api/events/summary${query}`, { token, deviceId }),
    focusTotal: () => call("GET", "/api/events/focus-total", { token, deviceId }),
  };
}

const count = (user, where = "") => Number(sql(`SELECT COUNT(*) FROM learning_events WHERE user_id='${user.id}' ${where}`)[0][0]);

export const scenarios = [
  {
    name: "migration 4: learning_events exists with user_id NOT NULL + FK, the three indexes, the type CHECK; recorded in schema_migrations",
    area: "S26 schema",
    async run() {
      assert.equal(sql("SELECT COUNT(*) FROM schema_migrations WHERE version IN (1,2,3,4)")[0][0], "4");

      const columns = Object.fromEntries(sql("SELECT column_name, is_nullable, data_type FROM information_schema.columns WHERE table_schema='devlife_harness' AND table_name='learning_events'").map((row) => [row[0], row.slice(1)]));

      for (const [column, nullable, type] of [["id", "NO", "bigint"], ["user_id", "NO", "char"], ["device_id", "YES", "varchar"], ["event_type", "NO", "varchar"], ["concept_id", "YES", "varchar"], ["occurred_at", "NO", "datetime"], ["payload", "NO", "json"], ["client_id", "NO", "varchar"], ["received_at", "NO", "datetime"]]) {
        assert.deepEqual(columns[column], [nullable, type], column);
      }

      const indexes = new Set(sql("SELECT index_name FROM information_schema.statistics WHERE table_schema='devlife_harness' AND table_name='learning_events'").map((row) => row[0]));

      for (const name of ["PRIMARY", "ix_events_user_time", "ix_events_user_concept", "uq_events_client"]) {
        assert.ok(indexes.has(name), name);
      }

      assert.ok(Number(sql("SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema='devlife_harness' AND table_name='learning_events' AND column_name='user_id' AND referenced_table_name='users'")[0][0]) >= 1);
      assert.ok(Number(sql("SELECT COUNT(*) FROM information_schema.check_constraints WHERE constraint_schema='devlife_harness' AND constraint_name='chk_events_type'")[0][0]) >= 1);
    },
  },
  {
    name: "a batch with one event of EVERY type is accepted and stored for the session's user and device (a forged device in the body is ignored)",
    area: "S26 ingest",
    async run({ student }) {
      const a = await session(student, "notebook");
      const events = Object.values(GOOD).map((make) => make());

      events[0].deviceId = "forged-device";
      events[0].userId = "forged-user";

      const reply = await a.batch(events);

      assert.equal(reply.status, 200, reply.text);
      assert.equal(reply.body.accepted, 7);
      assert.deepEqual(reply.body.results.map((r) => r.status), Array(7).fill("ACCEPTED"));
      assert.deepEqual(reply.body.results.map((r) => r.index), [0, 1, 2, 3, 4, 5, 6]);
      assert.equal(count(student), 7);
      assert.equal(count(student, `AND device_id='${a.deviceId}'`), 7, "every event carries the SESSION's device");
      assert.equal(sql(`SELECT COUNT(*) FROM learning_events WHERE device_id='forged-device' OR user_id='forged-user'`)[0][0], "0");

      const row = sql(`SELECT event_type, concept_id, payload, received_at >= occurred_at FROM learning_events WHERE user_id='${student.id}' AND event_type='VIDEO_MILESTONE'`)[0];

      assert.equal(row[1], "introducao");
      assert.deepEqual(JSON.parse(row[2]), { percent: 50, positionSeconds: 300, durationSeconds: 600 });
      assert.equal(row[3], "1");
      assert.equal(sql(`SELECT concept_id IS NULL FROM learning_events WHERE user_id='${student.id}' AND event_type='SESSION_FOCUS_TICK'`)[0][0], "1", "a focus tick belongs to no lesson");
    },
  },
  {
    name: "the occurrence time is kept to the millisecond; an event from days ago (an offline device) is stored with its own time",
    area: "S26 ingest",
    async run({ student }) {
      const a = await session(student, "late");
      const at = "2026-11-10T13:14:15.678Z";
      const reply = await a.batch([ev("LESSON_STARTED", "introducao", {}, { occurredAt: at })]);

      assert.equal(reply.body.accepted, 1);
      assert.equal(sql(`SELECT DATE_FORMAT(occurred_at, '%Y-%m-%dT%H:%i:%s.%fZ') FROM learning_events WHERE user_id='${student.id}'`)[0][0].slice(0, 23), "2026-11-10T13:14:15.678");
      assert.ok(sql(`SELECT received_at > occurred_at FROM learning_events WHERE user_id='${student.id}'`)[0][0] === "1", "received_at is when the bridge stored it");
    },
  },
  {
    name: "schema: each invalid event is REJECTED on its own with a reason, and the valid events of the same batch are stored",
    area: "S26 validation",
    async run({ student }) {
      const a = await session(student, "validator");
      const cases = [
        ["unknown type", ev("SOMETHING_ELSE", "introducao", {}), /unknown eventType/],
        ["missing concept", ev("LESSON_STARTED", null, {}), /needs a conceptId/],
        ["bad milestone", ev("VIDEO_MILESTONE", "introducao", { percent: 30 }), /25, 50, 75 or 100/],
        ["unknown field", ev("VIDEO_MILESTONE", "introducao", { percent: 25, secret: 1 }), /no field 'secret'/],
        ["missing field", ev("EXERCISE_SUBMITTED", "introducao", { correct: true }), /exerciseId/],
        ["correct > total", ev("REVIEW_PASSED", "introducao", { correct: 6, total: 5 }), /more than 'total'/],
        ["bad note action", ev("NOTE_TAKEN", "introducao", { action: "deleted", length: 1 }), /created/],
        ["focus 0 s", ev("SESSION_FOCUS_TICK", null, { seconds: 0 }), /between 1 and 300/],
        ["focus 301 s", ev("SESSION_FOCUS_TICK", null, { seconds: 301 }), /between 1 and 300/],
        ["future", ev("LESSON_STARTED", "introducao", {}, { occurredAt: new Date(Date.now() + 3_600_000).toISOString() }), /future/],
        ["too old", ev("LESSON_STARTED", "introducao", {}, { occurredAt: ago(120 * 86_400_000) }), /older than 90 days/],
        ["not a date", ev("LESSON_STARTED", "introducao", {}, { occurredAt: "yesterday" }), /ISO 8601/],
        ["bad id", ev("LESSON_STARTED", "introducao", {}, { id: "x y" }), /id must be/],
        ["payload not an object", ev("LESSON_STARTED", "introducao", [1, 2]), /payload must be an object/],
        ["payload too large", ev("LESSON_STARTED", "introducao", { source: "x".repeat(5000) }), /source|larger/],
        ["not an object", "just text", /must be an object/],
      ];
      const valid = GOOD.NOTE_TAKEN();
      const reply = await a.batch([valid, ...cases.map(([, event]) => event)]);

      assert.equal(reply.status, 200, reply.text);
      assert.equal(reply.body.accepted, 1);
      assert.equal(reply.body.rejected, cases.length);
      assert.equal(reply.body.results[0].status, "ACCEPTED");

      cases.forEach(([name, , reason], index) => {
        const result = reply.body.results[index + 1];

        assert.equal(result.status, "REJECTED", name);
        assert.match(result.error, reason, name);
      });

      assert.equal(count(student), 1, "only the valid one was stored");
    },
  },
  {
    name: "a batch that is not a list is 400, one with more than 200 events is 413, a body over the limit is 413; nothing is stored",
    area: "S26 validation",
    async run({ student }) {
      const a = await session(student, "limits");

      assert.equal((await a.batch({ nothing: true })).status, 400);
      assert.equal((await a.batch("text")).status, 400);
      assert.equal((await a.batch(Array.from({ length: 201 }, () => GOOD.LESSON_STARTED()))).status, 413);
      assert.equal((await a.batch(Array.from({ length: 200 }, () => GOOD.LESSON_STARTED()))).status, 200, "200 is allowed");
      assert.equal((await a.batch({ events: [GOOD.NOTE_TAKEN()] })).status, 200, "{events: [...]} is accepted too");
      assert.equal((await a.batch([])).status, 200, "an empty list is a no-op");
      assert.equal(count(student), 201);
    },
  },
  {
    name: "idempotent: the same batch sent twice stores nothing the second time (DUPLICATE), with ids and without (derived ids)",
    area: "S26 idempotency",
    async run({ student }) {
      const a = await session(student, "retry");
      const withIds = [GOOD.LESSON_STARTED(), GOOD.VIDEO_MILESTONE()];
      const withoutIds = [{ eventType: "NOTE_TAKEN", conceptId: "introducao", occurredAt: "2026-11-14T10:00:00.000Z", payload: { action: "edited", length: 5 } }];
      const first = await a.batch([...withIds, ...withoutIds]);
      const again = await a.batch([...withIds, ...withoutIds]);

      assert.deepEqual(first.body.results.map((r) => r.status), ["ACCEPTED", "ACCEPTED", "ACCEPTED"]);
      assert.deepEqual(again.body.results.map((r) => r.status), ["DUPLICATE", "DUPLICATE", "DUPLICATE"]);
      assert.equal(again.body.accepted, 0);
      assert.equal(again.body.duplicates, 3);
      assert.deepEqual(again.body.results.map((r) => r.id), first.body.results.map((r) => r.id), "the same ids come back");
      assert.match(first.body.results[2].id, /^d-[0-9a-f]{40}$/, "an event with no id gets a derived one");
      assert.equal(count(student), 3);

      const twice = ev("LESSON_STARTED", "introducao", {});
      const inOne = await a.batch([twice, twice]);

      assert.deepEqual(inOne.body.results.map((r) => r.status), ["ACCEPTED", "DUPLICATE"], "the same event twice in one batch: the first counts");
      assert.equal(count(student), 4);
    },
  },
  {
    name: "the same batch arriving 8 times AT THE SAME MOMENT is stored exactly once, nobody gets a 500",
    area: "S26 concurrency",
    async run({ student }) {
      const a = await session(student, "storm");
      const batch = Array.from({ length: 50 }, () => GOOD.VIDEO_MILESTONE());
      const replies = await Promise.all(Array.from({ length: 8 }, async () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
          const reply = await a.batch(batch);

          if (reply.status !== 503) {
            return reply;
          }

          await new Promise((resolve) => setTimeout(resolve, 150));
        }

        throw new Error("still busy");
      }));

      assert.ok(replies.every((reply) => reply.status === 200), replies.map((reply) => reply.status).join());
      assert.equal(count(student), 50, "exactly 50 rows, not 400");
      assert.equal(replies.reduce((total, reply) => total + reply.body.accepted, 0), 50, "each event was accepted by exactly one of the 8 requests");
    },
  },
  {
    name: "twelve users storing events at the same moment: all stored, each only their own (no deadlock between users)",
    area: "S26 concurrency",
    async run() {
      const users = [];

      for (let index = 0; index < 12; index += 1) {
        users.push(await registerStudent(`ev${index}`));
      }

      const sessions = await Promise.all(users.map((user, index) => session(user, `u${index}`)));
      const replies = await Promise.all(sessions.map((s, index) => s.batch(Array.from({ length: 20 }, () => ev("VIDEO_MILESTONE", `concept-${index}`, { percent: 25 })))));

      replies.forEach((reply) => assert.equal(reply.status, 200, reply.text));

      for (const [index, user] of users.entries()) {
        assert.equal(count(user), 20);
        assert.equal(count(user, `AND concept_id='concept-${index}'`), 20, "only their own events");
      }
    },
  },
  {
    name: "ownership: another user's events are never visible, the same client id is a different event for each user, anonymous is 401",
    area: "S26 isolation",
    async run({ student, other }) {
      const a = await session(student, "owner");
      const b = await session(other, "stranger");
      const shared = randomUUID();

      await a.batch([ev("NOTE_TAKEN", "secret-a", { action: "created", length: 3 }, { id: shared }), GOOD.SESSION_FOCUS_TICK()]);

      const theirs = await b.batch([ev("NOTE_TAKEN", "secret-b", { action: "created", length: 9 }, { id: shared })]);

      assert.equal(theirs.body.results[0].status, "ACCEPTED", "an id another user used is not a duplicate for this one");
      assert.equal(count(student), 2);
      assert.equal(count(other), 1);

      const since = `?since=${encodeURIComponent(ago(30 * 86_400_000))}`;
      const seenByB = (await b.summary(since)).body;

      assert.equal(seenByB.totalEvents, 1);
      assert.deepEqual(seenByB.concepts.map((c) => c.conceptId), ["secret-b"], "B sees only B");
      assert.equal(seenByB.focusSeconds, 0, "and not A's focus time");

      const seenByA = (await a.summary(since)).body;

      assert.equal(seenByA.totalEvents, 2);
      assert.ok(!seenByA.concepts.some((c) => c.conceptId === "secret-b"));
      assert.equal((await call("POST", "/api/events/batch", { body: [GOOD.NOTE_TAKEN()] })).status, 401);
      assert.equal((await call("GET", "/api/events/summary")).status, 401);
      assert.equal((await call("GET", "/api/events/focus-total")).status, 401);
    },
  },
  {
    name: "summary: focus minutes, events by type, concepts touched and the busiest concepts, in the period asked",
    area: "S26 summary",
    async run({ student }) {
      const a = await session(student, "reader");
      const base = Date.now();
      const at = (minutes) => new Date(base - minutes * 60_000).toISOString();
      const old = new Date(base - 3 * 86_400_000).toISOString();

      await a.batch([
        ...Array.from({ length: 4 }, (_, i) => ev("SESSION_FOCUS_TICK", "java-a", { seconds: 30 }, { occurredAt: at(i + 1) })),
        ev("VIDEO_MILESTONE", "java-a", { percent: 25 }, { occurredAt: at(10) }),
        ev("VIDEO_MILESTONE", "java-a", { percent: 50 }, { occurredAt: at(9) }),
        ev("EXERCISE_SUBMITTED", "java-b", { exerciseId: "e1", correct: false }, { occurredAt: at(8) }),
        ev("REVIEW_PASSED", "java-c", { correct: 3, total: 3 }, { occurredAt: at(7) }),
        ev("LESSON_STARTED", "java-old", {}, { occurredAt: old }),
        ev("SESSION_FOCUS_TICK", null, { seconds: 300 }, { occurredAt: old }),
      ]);

      const since = new Date(base - 2 * 3_600_000).toISOString();
      const body = (await a.summary(`?since=${encodeURIComponent(since)}`)).body;

      assert.equal(body.totalEvents, 8, "the two events from 3 days ago are outside the period");
      assert.equal(body.focusSeconds, 120);
      assert.equal(body.focusMinutes, 2);
      assert.deepEqual(body.byType, { LESSON_STARTED: 0, VIDEO_MILESTONE: 2, EXERCISE_SUBMITTED: 1, REVIEW_PASSED: 1, REVIEW_FAILED: 0, NOTE_TAKEN: 0, SESSION_FOCUS_TICK: 4 });
      assert.equal(body.conceptsTouched, 3);
      assert.deepEqual(body.concepts.map((c) => [c.conceptId, c.events]), [["java-a", 6], ["java-b", 1], ["java-c", 1]]);
      assert.ok(body.lastEventAt);
      assert.equal(body.since, since.replace(/\.(\d{3})Z$/, ".$1Z"));

      const wide = (await a.summary(`?since=${encodeURIComponent(new Date(base - 10 * 86_400_000).toISOString())}`)).body;

      assert.equal(wide.totalEvents, 10);
      assert.equal(wide.focusSeconds, 420, "the old 300 s tick is in a wider period");
      assert.equal(wide.conceptsTouched, 4);

      const total = await a.focusTotal();

      assert.equal(total.status, 200, total.text);
      assert.equal(total.body.focusSeconds, 420, "all focus events are included independently of summary range");

      const nothing = (await a.summary(`?since=${encodeURIComponent(new Date(base + 3_600_000).toISOString())}&until=${encodeURIComponent(new Date(base + 7_200_000).toISOString())}`)).body;

      assert.equal(nothing.totalEvents, 0);
      assert.equal(nothing.focusMinutes, 0);
      assert.deepEqual(nothing.concepts, []);
      assert.equal(nothing.lastEventAt, null);
    },
  },
  {
    name: "summary with no 'since' is today (UTC) and the period is validated: bad moment, until before since, more than 366 days",
    area: "S26 summary",
    async run({ student }) {
      const a = await session(student, "today");

      await a.batch([GOOD.SESSION_FOCUS_TICK(), ev("LESSON_STARTED", "introducao", {}, { occurredAt: new Date(Date.now() - 2 * 86_400_000).toISOString() })]);

      const body = (await a.summary()).body;

      assert.equal(body.since, `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
      assert.equal(body.totalEvents, 1, "only today's");
      assert.equal((await a.summary("?since=tomorrow")).status, 400);
      assert.equal((await a.summary("?since=2026-11-14T10:00:00Z&until=2026-11-14T09:00:00Z")).status, 400);
      assert.equal((await a.summary("?since=2024-01-01T00:00:00Z&until=2026-01-01T00:00:00Z")).status, 400);
    },
  },
  {
    name: "append-only: no endpoint changes or deletes an event, and no statement in the code updates or deletes the table",
    area: "S26 immutability",
    async run({ student }) {
      const a = await session(student, "immutable");

      await a.batch([GOOD.NOTE_TAKEN()]);

      for (const method of ["PUT", "PATCH", "DELETE"]) {
        for (const route of ["/api/events/batch", "/api/events/summary", "/api/events/1", "/api/events"]) {
          const status = (await call(method, route, { token: a.token, deviceId: a.deviceId, body: [GOOD.NOTE_TAKEN()] })).status;

          assert.ok([404, 405].includes(status), `${method} ${route} answered ${status}`);
        }
      }

      const directory = path.join(ROOT, "src", "main", "java", "com", "devlife", "events");

      for (const file of readdirSync(directory)) {
        const source = readFileSync(path.join(directory, file), "utf8");

        assert.ok(!/(UPDATE|DELETE\s+FROM|TRUNCATE|DROP)\s+`?learning_events/i.test(source), `${file} modifies learning_events`);
      }

      assert.equal(count(student), 1);
    },
  },
  {
    name: "platform health (ADMIN) reports the event throughput; a student cannot see it and /api/health shows no numbers",
    area: "S26 platform health",
    async run({ admin, student }) {
      const a = await session(student, "metered");

      await a.batch(Array.from({ length: 5 }, () => GOOD.VIDEO_MILESTONE()));
      await a.batch([GOOD.VIDEO_MILESTONE(), ev("LESSON_STARTED", null, {})]);

      const platform = (await call("GET", "/api/platform/health", { token: admin.token })).body;

      assert.ok(platform.learningEvents, "a learningEvents block");
      assert.ok(platform.learningEvents.accepted >= 6);
      assert.ok(platform.learningEvents.rejected >= 1, "the invalid one was counted");
      assert.ok(platform.learningEvents.batches >= 2);
      assert.ok(platform.learningEvents.lastMinute >= 6, "events received in the last minute");
      assert.ok(platform.learningEvents.last5Minutes >= platform.learningEvents.lastMinute);
      assert.match(platform.learningEvents.lastReceivedAt, /^\d{4}-\d\d-\d\dT/);
      assert.equal(platform.sync, "UP", "the component statuses are untouched");
      assert.equal((await call("GET", "/api/platform/health", { token: student.token })).status, 403);
      assert.equal((await call("GET", "/api/health")).body.learningEvents, undefined);
    },
  },
  {
    name: "running the migration again (twice) changes no event; the migration-4 record is there once",
    area: "S26 migration",
    async run({ student }) {
      const a = await session(student, "preserved");

      await a.batch(Array.from({ length: 6 }, () => GOOD.NOTE_TAKEN()));

      const before = sql("SELECT COUNT(*), MIN(id), MAX(id), SUM(CRC32(CONCAT(client_id, payload))) FROM learning_events")[0].join();
      const run = () => spawnSync("java", javaArgs("com.devlife.persistence.StorageServerRunner", "--init-schema"), { cwd: ROOT, env: bridgeEnvironment(), encoding: "utf8" });

      assert.equal(run().status, 0);
      assert.equal(run().status, 0);
      assert.equal(sql("SELECT COUNT(*), MIN(id), MAX(id), SUM(CRC32(CONCAT(client_id, payload))) FROM learning_events")[0].join(), before, "rows before = rows after, bit for bit");
      assert.equal(sql("SELECT COUNT(*) FROM schema_migrations WHERE version = 4")[0][0], "1");
    },
  },

  // ---- The browser side: the app's real services and the real dispatcher, on a simulated device ----------------------

  {
    name: "browser: studying records the events by itself: lesson started and each checkpoint (the highest one crossed, once), sent to the bridge with no action",
    area: "S26 dispatcher",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.study(concepts[0], 30);
      await a.device.study(concepts[0], 60);
      await a.device.study(concepts[0], 100);
      await a.device.study(concepts[0], 100);
      await a.device.study(concepts[1], 80);

      const stored = await a.device.eventually(async () => count(student) >= 6, { timeoutMs: 20_000 });

      assert.ok(stored.ok, `expected 6 events, found ${count(student)}`);
      await new Promise((resolve) => setTimeout(resolve, 2_500));

      const rows = eventsOf(student);
      const summary = rows.map((row) => `${row.type}${row.payload.percent ? `:${row.payload.percent}` : ""}@${row.concept}`);

      assert.deepEqual(summary.filter((entry) => entry.endsWith(`@${concepts[0]}`)), [`LESSON_STARTED@${concepts[0]}`, `VIDEO_MILESTONE:25@${concepts[0]}`, `VIDEO_MILESTONE:50@${concepts[0]}`, `VIDEO_MILESTONE:100@${concepts[0]}`], "watching to 100 % twice records the 100 once");
      assert.deepEqual(summary.filter((entry) => entry.endsWith(`@${concepts[1]}`)), [`LESSON_STARTED@${concepts[1]}`, `VIDEO_MILESTONE:75@${concepts[1]}`], "a seek to 80 % is the 75 checkpoint, once");
      assert.equal(rows.length, 6, "nothing else, nothing twice");
      assert.ok(rows.every((row) => row.device === a.identity.id), "each event carries the device of the session");
      assert.equal((await a.device.eventStats()).queued, 0, "and the queue is empty");
    },
  },
  {
    name: "browser: an exercise, a finished review and a note are events too; a note edited again within a minute is not announced again",
    area: "S26 dispatcher",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const exercise = await a.device.submitExercise();

      await a.device.completeReview(concepts[2], 5, 5);
      await a.device.completeReview(concepts[2], 0, 5);
      await a.device.note(concepts[3], "first words");
      await a.device.note(concepts[3], "first words and more");

      assert.ok((await a.device.eventually(async () => count(student) >= 4, { timeoutMs: 20_000 })).ok);
      await new Promise((resolve) => setTimeout(resolve, 2_500));

      const rows = eventsOf(student);
      const by = (type) => rows.filter((row) => row.type === type);

      assert.equal(rows.length, 4, rows.map((row) => row.type).join());
      assert.deepEqual([by("EXERCISE_SUBMITTED")[0].concept, by("EXERCISE_SUBMITTED")[0].payload.exerciseId, by("EXERCISE_SUBMITTED")[0].payload.correct, by("EXERCISE_SUBMITTED")[0].payload.attempts], [exercise.conceptId, exercise.exerciseId, false, 1]);
      assert.deepEqual([by("REVIEW_PASSED")[0].payload.correct, by("REVIEW_PASSED")[0].payload.total], [5, 5]);
      assert.deepEqual([by("REVIEW_FAILED")[0].payload.correct, by("REVIEW_FAILED")[0].payload.total], [0, 5]);
      assert.deepEqual(by("NOTE_TAKEN").map((row) => [row.concept, row.payload.action, row.payload.length]), [[concepts[3], "created", 11]], "one NOTE_TAKEN: created; the quick edit was not announced");
    },
  },
  {
    name: "browser OFFLINE: events wait in the queue, nothing reaches the bridge, and when the network is back every event is stored exactly once",
    area: "S26 offline",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.setNetwork(false);
      await a.device.study(concepts[0], 55);
      await a.device.note(concepts[1], "written offline");
      await a.device.recordEvent({ eventType: "SESSION_FOCUS_TICK", conceptId: concepts[0], payload: { seconds: 30 } });
      await new Promise((resolve) => setTimeout(resolve, 4_000));

      const waiting = await a.device.eventStats();

      assert.equal(count(student), 0, "nothing reached the bridge");
      assert.equal(waiting.queued, 4, "LESSON_STARTED, the 50 % checkpoint (one jump, one event), NOTE_TAKEN and FOCUS_TICK are all waiting");
      assert.ok(waiting.failures >= 1, "the dispatcher knows it failed");
      assert.equal(waiting.sent, 0);

      await a.device.setNetwork(true);

      const flushed = await a.device.eventually(async () => count(student) === 4, { timeoutMs: 45_000 });

      assert.ok(flushed.ok, `after reconnecting: ${count(student)} stored of 4`);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      assert.equal(count(student), 4, "exactly once");
      assert.equal(Number(sql(`SELECT COUNT(DISTINCT client_id) FROM learning_events WHERE user_id='${student.id}'`)[0][0]), 4);
      assert.equal((await a.device.eventStats()).queued, 0);

      const when = sql(`SELECT occurred_at < received_at - INTERVAL 2 SECOND FROM learning_events WHERE user_id='${student.id}' AND event_type='LESSON_STARTED'`)[0][0];

      assert.equal(when, "1", "the events keep the time they HAPPENED, not the time they were sent");
    },
  },
  {
    name: "browser: the bridge is killed while the learner studies; after it restarts the queue is delivered, once",
    area: "S26 recovery",
    async run({ student, concepts, track, stack }) {
      const a = track(await signedIn("A", student));

      stack.bridge.kill("SIGKILL");
      await a.device.study(concepts[2], 30);
      await a.device.recordEvent({ eventType: "SESSION_FOCUS_TICK", conceptId: concepts[2], payload: { seconds: 30 } });
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      assert.equal((await a.device.eventStats()).queued, 3);

      stack.bridge = await restartBridge(stack.bridge);

      const delivered = await a.device.eventually(async () => count(student) === 3, { timeoutMs: 90_000 });

      assert.ok(delivered.ok, `stored: ${count(student)}`);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      assert.equal(count(student), 3);
      assert.equal((await a.device.eventStats()).queued, 0);
    },
  },
  {
    name: "browser, LOST ANSWER: the bridge already has the events but the device never heard; it sends them again and nothing is stored twice",
    area: "S26 idempotency",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.setNetwork(false);
      await a.device.study(concepts[3], 55);
      await new Promise((resolve) => setTimeout(resolve, 2_500));

      const queued = JSON.parse((await a.device.dumpStorage())["devlife.events.v1"]).events;

      assert.equal(queued.length, 2, "LESSON_STARTED and the 50 % checkpoint");

      // the bridge received them (the reply was lost): the same events, the same ids, through another connection
      const raw = await login(student, "raw-same-user");
      const direct = await call("POST", "/api/events/batch", { token: raw.token, deviceId: "raw-same-user", body: queued });

      assert.equal(direct.body.accepted, 2);
      assert.equal(count(student), 2);

      await a.device.setNetwork(true);
      assert.ok((await a.device.eventually(async () => (await a.device.eventStats()).queued === 0, { timeoutMs: 45_000 })).ok, "the DUPLICATE answers settled the queue");
      assert.equal(count(student), 2, "still two, not four");
    },
  },
  {
    name: "browser REFRESH: events recorded offline survive a page reload (the same storage) and are delivered after the next sign-in",
    area: "S26 recovery",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.setNetwork(false);
      await a.device.study(concepts[4], 30);
      await new Promise((resolve) => setTimeout(resolve, 2_000));

      const storage = await a.device.dumpStorage();

      assert.equal(JSON.parse(storage["devlife.events.v1"]).events.length, 2);
      await a.device.close();

      const again = track(await signedIn("A2", student, { storage }));

      assert.ok((await again.device.eventually(async () => count(student) === 2, { timeoutMs: 30_000 })).ok, `stored ${count(student)}`);
      assert.equal(count(student), 2);
    },
  },
  {
    name: "browser OWNERSHIP: events queued by one user are never sent under another user's session on the same browser; they go with their owner",
    area: "S26 isolation",
    async run({ student, other, concepts, track }) {
      const first = track(await signedIn("X", student));

      await first.device.setNetwork(false);
      await first.device.study(concepts[5], 30);
      await new Promise((resolve) => setTimeout(resolve, 2_000));

      const storage = await first.device.dumpStorage();

      assert.equal(JSON.parse(storage["devlife.events.v1"]).events.length, 2);
      await first.device.close();

      // somebody else signs in on the same browser
      const second = track(await signedIn("Y", other, { storage }));

      await new Promise((resolve) => setTimeout(resolve, 4_000));
      assert.equal(count(other), 0, "nothing of X's was sent as Y");
      assert.equal(count(student), 0, "and X's events are still waiting, not lost");

      const afterY = await second.device.dumpStorage();

      assert.equal(afterY["devlife.events.v1"], undefined, "Y's browser has no queue of X");
      assert.ok(Object.keys(afterY).some((key) => key.startsWith("devlife.stash.") && key.endsWith(".devlife.events.v1")), "X's queue is set aside with its owner");
      await second.device.close();

      // X comes back
      const back = track(await signedIn("X2", student, { storage: afterY }));

      assert.ok((await back.device.eventually(async () => count(student) === 2, { timeoutMs: 30_000 })).ok, `X's events: ${count(student)}`);
      assert.equal(count(other), 0, "never as Y");
      assert.equal(Number(sql(`SELECT COUNT(*) FROM learning_events WHERE user_id='${student.id}' AND device_id LIKE 'harness-Y%'`)[0][0]), 0);
    },
  },
  {
    name: "browser, regression found in Sprint 26: two fresh devices with the app's REAL review service make no phantom records and no conflicts",
    area: "S26 / sync baseline",
    async run({ student, concepts, track }) {
      // reviewService.seedBaseline stamps a review record on each of the 59 lessons the course marks as studied, the moment
      // the app opens. They are the course baseline, not something the learner did: they must never travel.
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await new Promise((resolve) => setTimeout(resolve, 8_000));
      assert.equal(Number(sql(`SELECT COUNT(*) FROM sync_records WHERE user_id='${student.id}'`)[0][0]), 0, "nothing was studied: nothing is on the server");
      assert.equal(Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}'`)[0][0]), 0);

      await a.device.study(concepts[0], 30);
      await new Promise((resolve) => setTimeout(resolve, 8_000));
      assert.equal(Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}'`)[0][0]), 0, "and studying one lesson does not wake the baseline");
      assert.ok(Number(sql(`SELECT COUNT(*) FROM sync_records WHERE user_id='${student.id}' AND section='reviews'`)[0][0]) <= 1, "at most the one lesson that was studied");
      assert.ok(((await b.device.progress())[concepts[0]]?.percent ?? 0) >= 30, "and B still received it");
    },
  },
  {
    name: "browser: the client reads the bridge's summary of the day: focus minutes, events by type and concepts touched",
    area: "S26 summary",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      for (let tick = 0; tick < 4; tick += 1) {
        await a.device.recordEvent({ eventType: "SESSION_FOCUS_TICK", conceptId: concepts[6], payload: { seconds: 30 } });
      }

      await a.device.study(concepts[6], 30);
      assert.ok((await a.device.eventually(async () => count(student) === 6, { timeoutMs: 20_000 })).ok, `stored ${count(student)} of 6`);

      const since = new Date(Date.now() - 3_600_000).toISOString();
      const summary = await a.device.call("eventSummary", { since });

      assert.equal(summary.focusSeconds, 120);
      assert.equal(summary.focusMinutes, 2);
      assert.equal(summary.byType.SESSION_FOCUS_TICK, 4);
      assert.equal(summary.byType.VIDEO_MILESTONE, 1);
      assert.equal(summary.conceptsTouched, 1);
      assert.deepEqual(summary.concepts.map((c) => c.conceptId), [concepts[6]]);
    },
  },
];

// A device signed in as `user`, started the way the app starts it (the sync engine and the event dispatcher on).
let deviceCount = 0;

async function signedIn(name, user, { storage } = {}) {
  const device = await Device.open(name, { storage });
  const identity = { id: `harness-${name}-${Date.now().toString(36)}${deviceCount++}`, name: `Harness ${name}` };

  await device.login(user, identity.id, identity.name);
  await device.start();

  return { device, identity };
}

function eventsOf(user) {
  return sql(`SELECT event_type, concept_id, payload, device_id FROM learning_events WHERE user_id='${user.id}' ORDER BY occurred_at, id`).map((row) => ({
    type: row[0],
    concept: row[1] === "NULL" ? null : row[1],
    payload: JSON.parse(row[2]),
    device: row[3],
  }));
}
