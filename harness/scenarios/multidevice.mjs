import assert from "node:assert/strict";
import { Device } from "../lib/device.mjs";
import { call, login } from "../lib/api.mjs";
import { restartBridge } from "../lib/stack.mjs";

// The user story of Sprint 23, run against today's engine (v1: whole-snapshot reconcile).
//
// `todo` marks what Sprint 23 has to make true: it is expected to FAIL today (that failure is the baseline
// evidence) and the runner tells you when it starts passing, so the flag can be removed. Everything without
// `todo` works today and must keep working.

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
    todo: "Sprint 23 (S5): v1 never pulls while the app is open; B only sees A's data after a restart or a manual pull + page reload",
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
    todo: "Sprint 23 (S2, S5): v1 compares whole snapshots, so two disjoint edits are a global 'conflict' that stops sync",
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
    name: "server: two stale devices writing different progress records lose nothing (no last-writer-wins)",
    area: "No data loss",
    todo: "Sprint 23 (S2): PUT /api/progress deletes and re-inserts the whole section, so the second writer erases the first",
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
    todo: "Sprint 23 (S3): /api/sync/* does not exist yet",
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
