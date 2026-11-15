import assert from "node:assert/strict";
import { call } from "../lib/api.mjs";
import { sql } from "../lib/stack.mjs";
import { sprint25 } from "./multidevice.mjs";
import { device, lesson, upsert } from "./protocol.mjs";

// Sprint 25: conflicts of notes, from detection to resolution, and the diagnostics around them. Speaks the API
// directly so every field of every answer is checked.

const status = (response, index = 0) => response.body.results[index];

// A note edited from the same base on two devices: A's text is on the server, B's is in the conflict.
async function conflictOf(student, key, { base = "base", a: aText = "text from A", b: bText = "text from B" } = {}) {
  const a = await device(student, "a");
  const b = await device(student, "b");

  await a.push([upsert("notes", key, base)]);
  await a.push([upsert("notes", key, aText, 1)]);

  const second = await b.push([upsert("notes", key, bText, 1)]);

  assert.equal(status(second).status, "CONFLICT");

  return { a, b, id: status(second).conflictId };
}

const noteOnServer = (student, key) => sql(`SELECT content FROM notes WHERE user_id='${student.id}' AND concept_id='${key}'`)[0]?.[0];
const conflictRow = (id) => sql(`SELECT state, resolution, resolved_value FROM conflict_records WHERE id=${id}`)[0];

export const scenarios = [
  {
    name: "GET /api/sync/conflicts?state=DETECTED returns the conflict with both texts, the devices and the rule; RESOLVED is not listed",
    area: "S6 Conflict Center API",
    async run({ student, concepts }) {
      const { a, b, id } = await conflictOf(student, concepts[0]);
      const open = (await b.conflicts("DETECTED")).body.conflicts;

      assert.equal(open.length, 1);
      assert.equal(open[0].id, id);
      assert.equal(open[0].section, "notes");
      assert.equal(open[0].key, concepts[0]);
      assert.equal(open[0].state, "DETECTED");
      assert.equal(open[0].rule, "MANUAL");
      assert.equal(open[0].localValue, "text from B", "local_value is the device that lost");
      assert.equal(open[0].remoteValue, "text from A");
      assert.equal(open[0].deviceId, b.deviceId, "device_id is the one that lost");
      assert.equal(open[0].remoteDeviceId, a.deviceId);
      assert.ok(open[0].createdAt);
      assert.equal((await a.conflicts("DETECTED")).body.conflicts.length, 1, "the winning device sees it too");
      assert.equal(Number((await a.heartbeat({ watermark: 0 })).body.pendingConflicts), 1, "and the heartbeat counts it");

      await b.resolve(id, { choice: "remote" });

      assert.equal((await b.conflicts("DETECTED")).body.conflicts.length, 0);
      assert.equal((await b.conflicts("RESOLVED")).body.conflicts.length, 1);
      assert.equal(Number((await b.heartbeat({ watermark: 0 })).body.pendingConflicts), 0);
    },
  },
  {
    name: "resolve custom: the merged text becomes the note on the server, the conflict is RESOLVED, and both devices receive it through the feed",
    area: "S7 resolution",
    async run({ student, concepts }) {
      const key = concepts[1];
      const { a, b, id } = await conflictOf(student, key);
      const before = (await a.changes(0)).body.headSeq;
      const resolved = await b.resolve(id, { choice: "custom", value: "text from A + text from B" });

      assert.equal(resolved.status, 200, resolved.text);
      assert.equal(resolved.body.value, "text from A + text from B", "the answer carries the value to adopt at once");
      assert.equal(resolved.body.section, "notes");
      assert.equal(resolved.body.key, key);
      assert.ok(resolved.body.version >= 3);
      assert.equal(noteOnServer(student, key), "text from A + text from B");
      assert.deepEqual(conflictRow(id).slice(0, 2), ["RESOLVED", "custom"]);

      for (const d of [a, b]) {
        const feed = (await d.changes(before)).body.changes;

        assert.equal(feed.length, 1);
        assert.equal(feed[0].value, "text from A + text from B");
        assert.equal(feed[0].version, resolved.body.version);
      }

      // the agreed text is a normal version: the next edit from it is no conflict
      assert.equal(status(await b.push([upsert("notes", key, "then edited again", resolved.body.version)])).status, "APPLIED");
    },
  },
  {
    name: "resolve local / remote map to the texts as the SERVER holds them (local = the device that lost); both are kept in the record",
    area: "S7 resolution",
    async run({ student, concepts }) {
      const first = await conflictOf(student, concepts[2]);
      const kept = await first.b.resolve(first.id, { choice: "local" });

      assert.equal(kept.status, 200, kept.text);
      assert.equal(noteOnServer(student, concepts[2]), "text from B", "local = B's text, the one that lost the race");
      assert.equal(conflictRow(first.id)[1], "local");

      const second = await conflictOf(student, concepts[3]);
      const adopted = await second.a.resolve(second.id, { choice: "remote" });

      assert.equal(adopted.status, 200, adopted.text);
      assert.equal(noteOnServer(student, concepts[3]), "text from A", "remote = the text the server held");
      assert.equal(adopted.body.value, "text from A");
      assert.equal(conflictRow(second.id)[1], "remote");

      const detail = (await second.a.conflicts("RESOLVED")).body.conflicts.find((c) => c.id === second.id);

      assert.equal(detail.localValue, "text from B", "the text that was not chosen is still kept");
      assert.equal(detail.remoteValue, "text from A");
      assert.equal(detail.resolvedValue, "text from A");
    },
  },
  {
    name: "a custom resolution without text is refused and nothing is erased; so are an unknown choice, an unknown id and a second resolution",
    area: "S7 resolution (nothing destructive)",
    async run({ student, concepts }) {
      const key = concepts[4];
      const { a, b, id } = await conflictOf(student, key);

      for (const body of [{ choice: "custom" }, { choice: "custom", value: "" }, { choice: "custom", value: "   " }, { choice: "custom", value: 42 }]) {
        assert.equal((await b.resolve(id, body)).status, 400, JSON.stringify(body));
      }

      assert.equal((await b.resolve(id, { choice: "banana" })).status, 400);
      assert.equal((await b.resolve(id, {})).status, 400);
      assert.equal(noteOnServer(student, key), "text from A", "the note is untouched");
      assert.equal(conflictRow(id)[0], "DETECTED", "the conflict is still open");
      assert.equal((await b.resolve(999999, { choice: "remote" })).status, 404);
      assert.equal((await b.resolve(id, { choice: "remote" })).status, 200);
      assert.equal((await a.resolve(id, { choice: "local" })).status, 404, "already resolved");
      assert.equal(noteOnServer(student, key), "text from A", "and the second answer changed nothing");
    },
  },
  {
    name: "a conflict follows the server's text: if the note changes again before the person decides, 'remote' never brings the old text back",
    area: "S7 resolution (nothing destructive)",
    async run({ student, concepts }) {
      const key = concepts[5];
      const { a, b, id } = await conflictOf(student, key);
      const later = await a.push([upsert("notes", key, "A kept writing", 2)]);

      assert.equal(status(later).status, "APPLIED");

      const open = (await b.conflicts("DETECTED")).body.conflicts[0];

      assert.equal(open.remoteValue, "A kept writing", "the conflict was refreshed");
      assert.equal(open.localValue, "text from B", "B's text is still there");

      await b.resolve(id, { choice: "remote" });
      assert.equal(noteOnServer(student, key), "A kept writing");
    },
  },
  {
    name: "a note deleted on one device and edited on the other is a conflict for the person; deleting is a decision, never automatic",
    area: "S6 Conflict Center API",
    async run({ student, concepts }) {
      const key = concepts[6];
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.push([upsert("notes", key, "to be deleted?")]);
      assert.equal(status(await a.push([{ opId: `del-${key}`, section: "notes", key, kind: "DELETE", baseVersion: 1 }])).status, "APPLIED");
      assert.equal(noteOnServer(student, key), undefined);

      const edit = await b.push([upsert("notes", key, "but B still wrote it", 1)]);

      assert.equal(status(edit).status, "CONFLICT", "not silently resurrected, not silently dropped");

      const open = (await b.conflicts("DETECTED")).body.conflicts[0];

      assert.equal(open.localValue, "but B still wrote it");
      assert.equal(open.remoteValue, null, "the server side is the deletion");

      assert.equal((await b.resolve(open.id, { choice: "local" })).status, 200);
      assert.equal(noteOnServer(student, key), "but B still wrote it", "the person decided to keep the text");
    },
  },
  {
    name: "ownership: another user cannot list, resolve or even learn about a conflict; an administrator's pull intent is irrelevant to it",
    area: "No ownership corruption",
    async run({ student, other, concepts }) {
      const key = concepts[7];
      const { id } = await conflictOf(student, key);
      const intruder = await device(other, "x");

      assert.equal((await intruder.conflicts("DETECTED")).body.conflicts.length, 0);
      assert.equal((await intruder.resolve(id, { choice: "custom", value: "hijacked" })).status, 404);
      assert.equal(noteOnServer(student, key), "text from A");
      assert.equal(conflictRow(id)[0], "DETECTED");
      assert.equal((await call("GET", "/api/sync/conflicts?state=DETECTED")).status, 401);
      assert.equal((await call("POST", `/api/sync/conflicts/${id}/resolve`, { body: { choice: "remote" } })).status, 401);
    },
  },
  {
    name: "resolving needs no administrator: it is the student's own data (no manual-sync intent involved)",
    area: "Student permissions",
    async run({ student, concepts }) {
      const { b, id } = await conflictOf(student, concepts[8]);
      const reply = await b.resolve(id, { choice: "custom", value: "student decides" });

      assert.equal(reply.status, 200, reply.text);
    },
  },
  {
    name: "GET /api/sync/diagnostics: head, epoch, watermark and lag per device, queue, heartbeat and open conflicts",
    area: "S8 diagnostics",
    async run({ student, concepts }) {
      const a = await device(student, "a");
      const b = await device(student, "b");

      await a.push([upsert("progress", concepts[0], lesson(30)), upsert("progress", concepts[1], lesson(40))], { since: 0 });
      await a.heartbeat({ watermark: 2, queueDepth: 0, state: "synced", appVersion: "sprint-25" });
      await b.heartbeat({ watermark: 0, queueDepth: 3, state: "pending", appVersion: "sprint-25", lastError: "SERVER_UNREACHABLE" });

      const body = (await call("GET", "/api/sync/diagnostics", { token: b.token, deviceId: b.deviceId })).body;

      assert.equal(body.currentDeviceId, b.deviceId);
      assert.equal(body.headSeq, 2);
      assert.equal(body.epoch, 1);
      assert.equal(body.devicesCount, 3, "the two sessions above and the one the account was registered from");
      assert.equal(body.openConflicts, 0);
      assert.equal(body.records >= 2, true);
      assert.ok(body.lastHeartbeatAt, "the current device's last heartbeat");

      const mine = body.devices.find((d) => d.deviceId === b.deviceId);
      const theirs = body.devices.find((d) => d.deviceId === a.deviceId);

      assert.equal(mine.current, true);
      assert.deepEqual([mine.watermark, mine.lag, mine.queueDepth, mine.state, mine.lastError], [0, 2, 3, "pending", "SERVER_UNREACHABLE"]);
      assert.deepEqual([theirs.watermark, theirs.lag, theirs.current, theirs.appVersion], [2, 0, false, "sprint-25"]);
      assert.equal((await call("GET", "/api/sync/diagnostics")).status, 401);
    },
  },
  {
    name: "GET /api/sync/history: pushes, conflicts detected and conflicts resolved, newest first, only this user's, filterable by device",
    area: "S8 history",
    async run({ student, other, concepts }) {
      const { a, b, id } = await conflictOf(student, concepts[9]);

      await b.resolve(id, { choice: "custom", value: "merged" });

      const all = (await call("GET", "/api/sync/history?limit=50", { token: a.token, deviceId: a.deviceId })).body.history;
      const kinds = all.map((entry) => entry.kind);

      assert.ok(kinds.includes("sync") && kinds.includes("conflict-detected") && kinds.includes("conflict-resolved"), kinds.join());
      assert.deepEqual(all.map((entry) => entry.at), [...all.map((entry) => entry.at)].sort().reverse(), "newest first");

      const resolved = all.find((entry) => entry.kind === "conflict-resolved");

      assert.equal(resolved.resolution, "custom");
      assert.equal(resolved.key, concepts[9]);

      const onlyA = (await call("GET", `/api/sync/history?device=${a.deviceId}`, { token: a.token, deviceId: a.deviceId })).body.history;

      assert.ok(onlyA.every((entry) => entry.deviceId === a.deviceId || entry.remoteDeviceId === a.deviceId));

      const stranger = await device(other, "z");

      assert.equal((await call("GET", "/api/sync/history", { token: stranger.token, deviceId: stranger.deviceId })).body.history.length, 0);
      assert.equal((await call("GET", "/api/sync/history")).status, 401);
    },
  },
  {
    name: "/api/platform/health (ADMIN) reports the sync model: open conflicts and the lag of the slowest device; /api/health keeps its contract",
    area: "S8 platform health",
    async run({ admin, student, concepts }) {
      await conflictOf(student, concepts[10]);

      const platform = (await call("GET", "/api/platform/health", { token: admin.token })).body;

      assert.equal(platform.sync, "UP", "the component status is still a string");
      assert.ok(platform.syncModel, "and the numbers are in their own block");
      assert.ok(platform.syncModel.openConflicts >= 1);
      assert.ok("maxLag" in platform.syncModel && "changes" in platform.syncModel);

      const plain = (await call("GET", "/api/health")).body;

      assert.equal(plain.sync, "UP");
      assert.equal(plain.syncModel, undefined, "the open health endpoint shows no numbers");
      assert.equal((await call("GET", "/api/platform/health", { token: student.token })).status, 403);
    },
  },
];

// The same story with the real browser engine on two simulated devices.
scenarios.push(...sprint25);
