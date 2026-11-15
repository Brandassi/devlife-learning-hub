import assert from "node:assert/strict";
import { Device } from "../lib/device.mjs";
import { call, login } from "../lib/api.mjs";
import { restartBridge, sql } from "../lib/stack.mjs";

// The user story of Sprint 23/24, run with the real browser engine (sync model v3) against a real bridge.
//
// Until Sprint 24 four of these were marked `todo` (they failed on the v1 whole-snapshot engine, which is the
// evidence the harness was built to give). They now pass and are regular regressions: a failure is a FAIL.

const dev = (name) => ({ id: `harness-${name}-${Date.now().toString(36)}`, name: `Harness ${name}` });
const SYNC_WAIT_MS = 30_000;

async function signedIn(name, student, { storage } = {}) {
  const device = await Device.open(name, { storage });
  const identity = dev(name);

  await device.login(student, identity.id, identity.name);
  await device.start();

  return { device, identity };
}

// MySQL's own copy, read with the device's session: what another device would be given.
const serverProgress = async (device) => (await call("GET", "/api/progress", { token: await device.call("token") })).body?.concepts ?? {};

// Waits until MySQL holds `conceptId` at `percent` or more (the device's automatic push happened).
const pushed = (conceptId, percent) => async (device) => ((await serverProgress(device))[conceptId]?.watchedPercent ?? 0) >= percent;

// Waits until the device's own progress shows `conceptId` at (at least) `percent`.
const reaches = (conceptId, percent) => async (device) => {
  const progress = await device.progress();

  return (progress[conceptId]?.percent ?? 0) >= percent ? progress : null;
};

export const scenarios = [
  {
    name: "baseline: a device that STARTS after another studied receives that progress (startup pull)",
    area: "Device B receives A",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.study(concepts[0], 40);
      assert.equal((await a.device.eventually(pushed(concepts[0], 40), { timeoutMs: SYNC_WAIT_MS })).ok, true, "A pushed to MySQL");

      const b = track(await signedIn("B", student));

      const onB = await b.device.progress();

      assert.equal(onB[concepts[0]]?.percent, 40, `B holds: ${JSON.stringify(onB)}`);
    },
  },
  {
    name: "Device B, ALREADY RUNNING, receives A's progress automatically: no button, no reload (user story)",
    area: "Device B receives A",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await a.device.study(concepts[1], 55);

      const arrived = await b.device.eventually(reaches(concepts[1], 55), { timeoutMs: SYNC_WAIT_MS });
      const status = await b.device.status();

      assert.ok(arrived.ok, `B did not receive A's progress within ${SYNC_WAIT_MS / 1000}s (B state=${status.state}, page reloads=${status.reloads})`);
      assert.equal(status.reloads, 0, "no reload was needed");
    },
  },
  {
    name: "both devices running, each studying a DIFFERENT lesson: both converge to the union, no conflict",
    area: "Convergence",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await Promise.all([a.device.study(concepts[2], 30), b.device.study(concepts[3], 60)]);

      const both = async (device) => {
        const progress = await device.progress();

        return (progress[concepts[2]]?.percent ?? 0) >= 30 && (progress[concepts[3]]?.percent ?? 0) >= 60 ? progress : null;
      };
      const [onA, onB] = await Promise.all([a.device.eventually(both, { timeoutMs: SYNC_WAIT_MS }), b.device.eventually(both, { timeoutMs: SYNC_WAIT_MS })]);
      const states = [(await a.device.status()).state, (await b.device.status()).state];

      assert.ok(onA.ok && onB.ok, `the devices did not converge (states: ${states.join(", ")})`);
    },
  },
  {
    name: "the SAME lesson studied on both devices at the same time: both converge to the highest progress",
    area: "Conflict only on the same record",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await Promise.all([a.device.study(concepts[0], 35), b.device.study(concepts[0], 80)]);

      const high = async (device) => ((await device.progress())[concepts[0]]?.percent ?? 0) >= 80;
      const [onA, onB] = await Promise.all([a.device.eventually(high, { timeoutMs: SYNC_WAIT_MS }), b.device.eventually(high, { timeoutMs: SYNC_WAIT_MS })]);

      assert.ok(onA.ok && onB.ok, "both reached 80%");
      assert.equal(Number(sql(`SELECT watched_percent FROM progress WHERE user_id='${student.id}' AND concept_id='${concepts[0]}'`)[0][0]), 80);
      assert.equal(Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}' AND state='DETECTED'`)[0][0]), 0, "nothing waits for a person");
    },
  },
  {
    name: "a note edited on both devices: nothing is overwritten; each keeps its text, the server keeps the first, both are in a conflict",
    area: "Notes rule",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await a.device.note(concepts[1], "base text");
      assert.ok((await b.device.eventually(async () => (await b.device.readNote(concepts[1])) === "base text", { timeoutMs: SYNC_WAIT_MS })).ok, "B received the first note");

      await Promise.all([a.device.note(concepts[1], "A writes"), b.device.note(concepts[1], "B writes")]);

      const conflicted = await a.device.eventually(async () => Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}' AND record_key='${concepts[1]}' AND state='DETECTED'`)[0][0]) === 1, { timeoutMs: SYNC_WAIT_MS });

      assert.ok(conflicted.ok, "the conflict was recorded once");
      await new Promise((resolve) => setTimeout(resolve, 6_000));

      const server = sql(`SELECT content FROM notes WHERE user_id='${student.id}' AND concept_id='${concepts[1]}'`)[0][0];
      const [onA, onB] = [await a.device.readNote(concepts[1]), await b.device.readNote(concepts[1])];

      assert.ok(["A writes", "B writes"].includes(server), "the server holds one of them");
      assert.deepEqual([onA, onB].sort(), ["A writes", "B writes"], "neither device lost its own text");
      assert.equal(Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}' AND record_key='${concepts[1]}'`)[0][0]), 1, "one conflict, not one per attempt");

      const row = sql(`SELECT local_value, remote_value FROM conflict_records WHERE user_id='${student.id}' AND record_key='${concepts[1]}'`)[0].join(" ");

      assert.ok(row.includes("A writes") && row.includes("B writes"), "both texts are kept in the record");
    },
  },
  {
    name: "B works OFFLINE while A keeps studying; when B is back, both devices hold the union and nothing was lost",
    area: "Recovery",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await b.device.setNetwork(false);
      await b.device.study(concepts[2], 45);
      await a.device.study(concepts[3], 65);
      await new Promise((resolve) => setTimeout(resolve, 8_000));

      assert.ok(["offline", "pending", "error"].includes((await b.device.status()).state), "B knows it is offline");
      assert.equal((await b.device.progress())[concepts[3]], undefined, "B has not seen A's work yet");

      await b.device.setNetwork(true);

      const both = async (device) => {
        const progress = await device.progress();

        return (progress[concepts[2]]?.percent ?? 0) >= 45 && (progress[concepts[3]]?.percent ?? 0) >= 65;
      };
      const [onA, onB] = await Promise.all([a.device.eventually(both, { timeoutMs: 60_000 }), b.device.eventually(both, { timeoutMs: 60_000 })]);

      assert.ok(onA.ok && onB.ok, "the union reached both devices");
      assert.equal((await b.device.status()).state, "synced");
      assert.equal(Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}'`)[0][0]), 0);
    },
  },
  {
    name: "a fresh device does not push the app's own baseline (the seeded 'estudado' lessons): the server holds only what was studied",
    area: "Fresh device seeding",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await a.device.study(concepts[4], 50);
      assert.ok((await b.device.eventually(reaches(concepts[4], 50), { timeoutMs: SYNC_WAIT_MS })).ok);
      await new Promise((resolve) => setTimeout(resolve, 6_000));

      assert.equal(Number(sql(`SELECT COUNT(*) FROM sync_records WHERE user_id='${student.id}' AND section='progress' AND record_key <> '@last'`)[0][0]), 1, "only the lesson that was studied");
      assert.equal(Number(sql(`SELECT COUNT(*) FROM progress WHERE user_id='${student.id}'`)[0][0]), 1);
    },
  },
  {
    name: "no duplicates: after both devices study and sync, MySQL has one row per lesson and one timeline row per event",
    area: "No duplicate records",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));
      const b = track(await signedIn("B", student));

      await a.device.study(concepts[5], 100);
      await b.device.study(concepts[5], 100);
      await a.device.study(concepts[6], 40);
      await new Promise((resolve) => setTimeout(resolve, 12_000));

      assert.deepEqual(sql(`SELECT concept_id, COUNT(*) FROM progress WHERE user_id='${student.id}' GROUP BY concept_id HAVING COUNT(*) > 1`), []);
      assert.deepEqual(sql(`SELECT concept_id, event_type, COUNT(*) FROM timeline_events WHERE user_id='${student.id}' GROUP BY concept_id, event_type HAVING COUNT(*) > 1`), []);
      assert.deepEqual(sql(`SELECT section, record_key, COUNT(*) FROM sync_records WHERE user_id='${student.id}' GROUP BY section, record_key HAVING COUNT(*) > 1`), []);
    },
  },
  {
    name: "server: two stale devices writing different progress records lose nothing (no last-writer-wins)",
    area: "No data loss",
    async run({ student, concepts }) {
      const a = await login(student, "raw-a");
      const b = await login(student, "raw-b");
      const record = (id) => ({ lastConceptId: id, concepts: { [id]: { currentTime: 5, duration: 100, watchedPercent: 5, status: "IN_PROGRESS" } } });

      assert.equal((await call("PUT", "/api/progress", { token: a.token, deviceId: "raw-a", body: record(concepts[4]) })).status, 200);
      assert.equal((await call("PUT", "/api/progress", { token: b.token, deviceId: "raw-b", body: record(concepts[5]) })).status, 200);

      const server = (await call("GET", "/api/progress", { token: a.token })).body.concepts;

      assert.ok(server[concepts[4]] && server[concepts[5]], `the server kept only: ${Object.keys(server).join(", ")}`);
    },
  },
  {
    name: "server: the sync API exists (heartbeat, changes, push)",
    area: "Sync API",
    async run({ student }) {
      const { token } = await login(student, "raw-api");

      assert.equal((await call("POST", "/api/sync/heartbeat", { token, deviceId: "raw-api", body: { watermark: 0 } })).status, 200);
      assert.equal((await call("GET", "/api/sync/changes?since=0", { token, deviceId: "raw-api" })).status, 200);
    },
  },
  {
    name: "recovery baseline: the bridge dies while A studies; A goes offline, then catches up when the bridge returns",
    area: "Recovery",
    async run({ student, concepts, track, stack }) {
      const a = track(await signedIn("A", student));

      stack.bridge.kill("SIGKILL");
      await a.device.study(concepts[6], 70);

      const offline = await a.device.eventually(async () => ["offline", "pending", "error"].includes((await a.device.status()).state), { timeoutMs: SYNC_WAIT_MS });

      assert.ok(offline.ok, "A noticed the outage");

      stack.bridge = await restartBridge(stack.bridge);

      const synced = await a.device.eventually(pushed(concepts[6], 70), { timeoutMs: 90_000 });

      assert.ok(synced.ok, `A did not recover (state=${(await a.device.status()).state})`);

      const b = track(await signedIn("B", student));

      assert.equal((await b.device.progress())[concepts[6]]?.percent, 70, "what A studied during the outage reached MySQL");
    },
  },
  {
    name: "refresh baseline: a device restarted from its own storage keeps its state and does not conflict",
    area: "Recovery",
    async run({ student, concepts, track }) {
      const a = track(await signedIn("A", student));

      await a.device.study(concepts[7], 25);
      assert.ok((await a.device.eventually(pushed(concepts[7], 25), { timeoutMs: SYNC_WAIT_MS })).ok, "A pushed to MySQL");

      const storage = await a.device.dumpStorage();

      await a.device.close();

      const reopened = track(await signedIn("A2", student, { storage }));
      const status = await reopened.device.status();

      assert.notEqual(status.state, "conflict");
      assert.equal((await reopened.device.progress())[concepts[7]]?.percent, 25);
    },
  },
  {
    name: "ownership: a second user on the same stack never receives another user's progress while running",
    area: "No ownership corruption",
    async run({ student, other, concepts, track }) {
      const a = track(await signedIn("A", student));
      const c = track(await signedIn("C", other));

      await a.device.study(concepts[8], 45);
      assert.ok((await a.device.eventually(pushed(concepts[8], 45), { timeoutMs: SYNC_WAIT_MS })).ok, "A pushed to MySQL");
      await new Promise((resolve) => setTimeout(resolve, 10_000));

      assert.equal(Object.keys(await c.device.progress()).includes(concepts[8]), false);
    },
  },
];

// ---- Sprint 25: conflicts of notes, from detection to resolution, with the real engine on two devices ----------------

const conflictRows = (student, key, state) => Number(sql(`SELECT COUNT(*) FROM conflict_records WHERE user_id='${student.id}' AND record_key='${key}'${state ? ` AND state='${state}'` : ""}`)[0][0]);
// The mysql client prints a newline as the two characters \n in batch mode: undo that.
const noteOnServer = (student, key) => sql(`SELECT content FROM notes WHERE user_id='${student.id}' AND concept_id='${key}'`)[0]?.[0]?.replace(/\\n/g, "\n");
const settled = (ms = 8_000) => new Promise((resolve) => setTimeout(resolve, ms));

// Two running devices, both holding `base`, then each edits the same note: one of them ends up in a conflict.
async function conflictedNote(student, key, track) {
  const a = track(await signedIn("A", student));
  const b = track(await signedIn("B", student));

  await a.device.note(key, "base text");
  assert.ok((await b.device.eventually(async () => (await b.device.readNote(key)) === "base text", { timeoutMs: SYNC_WAIT_MS })).ok, "B received the base text");

  await Promise.all([a.device.note(key, "line one\nwritten on A"), b.device.note(key, "line one\nwritten on B")]);

  const open = await a.device.eventually(async () => conflictRows(student, key, "DETECTED") === 1, { timeoutMs: SYNC_WAIT_MS });

  assert.ok(open.ok, "a conflict was recorded");

  const row = sql(`SELECT device_id FROM conflict_records WHERE user_id='${student.id}' AND record_key='${key}' AND state='DETECTED'`)[0];
  const loser = row[0] === a.identity.id ? a : b;
  const winner = loser === a ? b : a;

  return { a, b, loser, winner };
}

export const sprint25 = [
  {
    name: "Sprint 25 full flow: conflict between A and B, listed by the API, resolved with a merged text; both converge, RESOLVED, no reload",
    area: "S6/S7 Conflict Center",
    async run({ student, concepts, track }) {
      const key = concepts[0];
      const { a, b, loser, winner } = await conflictedNote(student, key, track);

      // both devices learn that a decision is waiting (heartbeat), the one that lost holds its text
      for (const d of [a, b]) {
        assert.ok((await d.device.eventually(async () => (await d.device.status()).openConflicts === 1, { timeoutMs: SYNC_WAIT_MS })).ok, `${d.identity.name} sees the open conflict`);
      }

      const api = await call("GET", "/api/sync/conflicts?state=DETECTED", { token: await a.device.call("token"), deviceId: a.identity.id });

      assert.equal(api.body.conflicts.length, 1);
      assert.equal(api.body.conflicts[0].key, key);
      assert.ok([api.body.conflicts[0].localValue, api.body.conflicts[0].remoteValue].every((text) => text.includes("written on")), "both texts are in the conflict");
      assert.equal((await loser.device.readNote(key)).includes(loser === a ? "written on A" : "written on B"), true, "the loser still shows its own text");
      assert.equal((await loser.device.syncDiagnostics()).held, 1, "and holds it");

      const merged = "line one\nwritten on A\nwritten on B";
      const outcome = await loser.device.resolveConflict(key, "custom", merged);

      assert.equal(outcome.outcome, "applied");
      assert.equal(outcome.choice, "custom");
      assert.equal(await loser.device.readNote(key), merged, "the resolving device has it immediately, before any sync");

      const both = async (device) => (await device.readNote(key)) === merged;
      const [onWinner, onLoser] = await Promise.all([winner.device.eventually(both, { timeoutMs: SYNC_WAIT_MS }), loser.device.eventually(both, { timeoutMs: SYNC_WAIT_MS })]);

      assert.ok(onWinner.ok && onLoser.ok, "both devices converge to the merged text");
      assert.equal(noteOnServer(student, key), merged);
      assert.equal(conflictRows(student, key, "RESOLVED"), 1);
      assert.equal(conflictRows(student, key, "DETECTED"), 0);
      assert.equal((await loser.device.syncDiagnostics()).held, 0, "the record is released on the device that resolved");
      assert.ok((await winner.device.eventually(async () => (await winner.device.status()).openConflicts === 0, { timeoutMs: SYNC_WAIT_MS })).ok, "the other device stops showing it");
      assert.equal((await winner.device.status()).reloads + (await loser.device.status()).reloads, 0, "no page reload on either device");

      // the agreed version is a normal version: the next edit is no conflict and travels
      await winner.device.note(key, `${merged}\nand more`);
      assert.ok((await loser.device.eventually(async () => (await loser.device.readNote(key)) === `${merged}\nand more`, { timeoutMs: SYNC_WAIT_MS })).ok);
      assert.equal(conflictRows(student, key), 1, "still the one conflict that was settled");
    },
  },
  {
    name: "resolved from the OTHER device (the one whose text is on the server): the device that was holding adopts the decision by itself",
    area: "S7 resolution",
    async run({ student, concepts, track }) {
      const key = concepts[1];
      const { loser, winner } = await conflictedNote(student, key, track);
      const loserText = await loser.device.readNote(key);
      const winnerText = await winner.device.readNote(key);

      // from the winner's device, "theirs" is the loser's text: the app must send `local`, not `remote`
      const result = await winner.device.resolveConflict(key, "theirs");

      assert.equal(result.choice, "local", "mapped by device");
      assert.equal(result.theirs, loserText);
      assert.equal(result.mine, winnerText);

      const adopted = async (device) => (await device.readNote(key)) === loserText;
      const [w, l] = await Promise.all([winner.device.eventually(adopted, { timeoutMs: SYNC_WAIT_MS }), loser.device.eventually(adopted, { timeoutMs: SYNC_WAIT_MS })]);

      assert.ok(w.ok && l.ok, "both ended with the text that was chosen");
      assert.equal(noteOnServer(student, key), loserText);
      assert.ok((await loser.device.eventually(async () => (await loser.device.syncDiagnostics()).held === 0, { timeoutMs: SYNC_WAIT_MS })).ok, "the loser released the record without anyone touching it");
      assert.equal((await loser.device.status()).openConflicts, 0);
      assert.equal(conflictRows(student, key, "DETECTED"), 0);
      assert.equal(conflictRows(student, key), 1, "no second conflict appeared on the way");
    },
  },
  {
    name: "'keep mine' on the device that holds the server's text keeps that text (a wrong side mapping would erase the person's own writing)",
    area: "S7 resolution (nothing destructive)",
    async run({ student, concepts, track }) {
      const key = concepts[2];
      const { loser, winner } = await conflictedNote(student, key, track);
      const winnerText = await winner.device.readNote(key);
      const result = await winner.device.resolveConflict(key, "mine");

      assert.equal(result.choice, "remote", "the server's text is the winner's own");
      assert.equal(noteOnServer(student, key), winnerText);
      assert.ok((await loser.device.eventually(async () => (await loser.device.readNote(key)) === winnerText, { timeoutMs: SYNC_WAIT_MS })).ok, "the other device follows the decision");
      assert.equal(conflictRows(student, key, "RESOLVED"), 1);
    },
  },
  {
    name: "while a conflict waits, the held device edits its note again: still ONE conflict (refreshed), nothing lost, nothing overwritten",
    area: "No duplicate conflicts",
    async run({ student, concepts, track }) {
      const key = concepts[3];
      const { loser, winner } = await conflictedNote(student, key, track);

      await loser.device.note(key, "line one\nB thought of something else");
      await settled(10_000);

      assert.equal(conflictRows(student, key), 1, "one conflict, not two");
      assert.equal(conflictRows(student, key, "DETECTED"), 1);
      assert.equal(await loser.device.readNote(key), "line one\nB thought of something else", "the device keeps what the person typed");
      assert.ok((await winner.device.readNote(key)).includes("written on"), "the winner keeps its text");

      const row = sql(`SELECT local_value FROM conflict_records WHERE user_id='${student.id}' AND record_key='${key}'`)[0][0];


      assert.ok(row.includes("B thought of something else"), "the conflict follows the latest text of the device that lost");
    },
  },
  {
    name: "the bridge restarts between the conflict and its resolution: the conflict survives and can still be resolved",
    area: "Recovery",
    async run({ student, concepts, track, stack }) {
      const key = concepts[4];
      const { loser, winner } = await conflictedNote(student, key, track);

      stack.bridge.kill("SIGKILL");
      await settled(3_000);
      stack.bridge = await restartBridge(stack.bridge);

      assert.equal(conflictRows(student, key, "DETECTED"), 1, "the conflict is in MySQL, not in the bridge");

      let result;

      for (let attempt = 0; attempt < 20 && !result; attempt += 1) {
        try {
          result = await loser.device.resolveConflict(key, "custom", "agreed after the restart");
        } catch {
          await settled(1_500);
        }
      }

      assert.ok(result, "resolved once the bridge was back");

      const agreed = async (device) => (await device.readNote(key)) === "agreed after the restart";

      assert.ok((await winner.device.eventually(agreed, { timeoutMs: 60_000 })).ok);
      assert.equal(conflictRows(student, key, "RESOLVED"), 1);
    },
  },
  {
    name: "Force full synchronization (S8): reads everything again, keeps what was held, replaces nothing and creates no conflict",
    area: "S8 recovery",
    async run({ student, concepts, track }) {
      const key = concepts[5];
      const { loser } = await conflictedNote(student, key, track);
      const before = await loser.device.readNote(key);
      const progressBefore = await loser.device.progress();
      const outcome = await loser.device.forceFullSync();

      assert.notEqual(outcome, "failed");
      assert.equal(await loser.device.readNote(key), before, "the held text is untouched");
      assert.deepEqual(await loser.device.progress(), progressBefore, "so is the progress");
      assert.equal((await loser.device.syncDiagnostics()).held, 1, "and it is still held");
      assert.equal(conflictRows(student, key), 1, "no new conflict");
      assert.equal((await loser.device.status()).openConflicts, 1);

      // and it really read the server again: something studied elsewhere arrives
      const other = track(await signedIn("C", student));

      await other.device.study(concepts[6], 60);
      assert.ok((await other.device.eventually(async () => ((await call("GET", "/api/progress", { token: await other.device.call("token") })).body.concepts?.[concepts[6]]?.watchedPercent ?? 0) >= 60, { timeoutMs: SYNC_WAIT_MS })).ok);
      await loser.device.forceFullSync();
      assert.ok((await loser.device.progress())[concepts[6]]?.percent >= 60, "the forced synchronization brought it");
    },
  },
];
