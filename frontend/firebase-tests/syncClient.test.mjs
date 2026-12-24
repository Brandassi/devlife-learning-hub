import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The Firestore sync client, the Firebase sign-up and the events, against the real emulators (npm run test:rules): two
// devices of one account meeting, the merge rules, operation ids, resync, and another account that must see nothing.

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const storage = new Map();
const session = new Map();
const store = (map) => ({
  getItem: (key) => map.get(key) ?? null,
  setItem: (key, value) => map.set(key, String(value)),
  removeItem: (key) => map.delete(key),
  key: (index) => [...map.keys()][index] ?? null,
  get length() { return map.size; },
});
const noop = () => undefined;
globalThis.window = {
  localStorage: store(storage),
  sessionStorage: store(session),
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", reload: noop, assign: noop },
  addEventListener: noop,
  removeEventListener: noop,
  dispatchEvent: () => true,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
};
globalThis.document = { addEventListener: noop, visibilityState: "visible", createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [] };

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
test.after(async () => {
  await vite.close();
  setTimeout(() => process.exit(), 200).unref();
});

// A "device" is a fresh module graph with its own registry: a new random device id, the same signed-in account.
async function device() {
  storage.delete("devlife.devices.v1");
  vite.moduleGraph.invalidateAll();

  const deviceStore = await vite.ssrLoadModule("/src/platform/device/deviceStore.ts");
  const client = (await vite.ssrLoadModule("/src/persistence/firestore/firestoreSyncClient.ts")).firestoreSyncClient;
  const provider = new (await vite.ssrLoadModule("/src/persistence/firestore/FirestoreStorageProvider.ts")).FirestoreStorageProvider();
  const events = await vite.ssrLoadModule("/src/persistence/firestore/firestoreEvents.ts");
  const accounts = await vite.ssrLoadModule("/src/platform/auth/firebaseAuthService.ts");
  const firebase = await vite.ssrLoadModule("/src/platform/firebase/firebaseApp.ts");

  return { id: deviceStore.getCurrentDeviceId(), client, provider, events, accounts, firebase };
}

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;
const op = (opId, section, key, value, baseVersion = 0, kind = "UPSERT") => ({ opId, section, key, kind, baseVersion, ...(kind === "DELETE" ? {} : { value }) });
const push = (device, ops, since = 0, epoch = 1) => device.client.push({ since, epoch, queueDepth: 0, state: "syncing", ops });
const progress = (percent, status = "IN_PROGRESS") => ({ currentTime: percent, duration: 100, watchedPercent: percent, status });

async function register(d, name = unique()) {
  const email = `${name}@example.test`;

  await d.accounts.registerWithFirebase({ firstName: "Teste", lastName: name, username: `u${name}`, phone: "11 99999-0000", email, password: "senha-forte-1" });

  return { email, uid: d.firebase.getFirebase().auth.currentUser.uid };
}

test("sign-up creates the account, its profile as an active student, and refuses a second one with the same username", async () => {
  const d = await device();
  const name = unique();
  const { uid, email } = await register(d, name);
  const profile = await d.accounts.restoreFirebaseSession();

  assert.equal(profile.kind, "authenticated");
  assert.equal(profile.session.user.id, uid);
  assert.equal(profile.session.user.role, "STUDENT");
  assert.equal(profile.session.user.status, "ACTIVE");
  assert.equal(profile.session.user.email, email);

  await d.accounts.signOutOfFirebase();
  assert.equal((await d.accounts.restoreFirebaseSession()).kind, "signed-out");

  await assert.rejects(
    () => d.accounts.registerWithFirebase({ firstName: "Outro", lastName: "", username: `u${name}`, phone: "11 99999-0000", email: `${unique()}@example.test`, password: "senha-forte-1" }),
    (error) => error.code === "CONFLICT" && error.field === "username",
  );
  assert.equal(d.firebase.getFirebase().auth.currentUser, null, "no half account is left signed in");

  await assert.rejects(() => d.accounts.signInWithFirebase(email, "errada-errada", true), (error) => error.code === "BAD_CREDENTIALS");
  await assert.rejects(() => d.accounts.signInWithFirebase("sem-arroba", "x", true), (error) => error.field === "identifier");
  const again = await d.accounts.signInWithFirebase(email, "senha-forte-1", true);
  assert.equal(again.user.id, uid);
  await d.accounts.signOutOfFirebase();
});

test("operations are applied with versions and a feed, and sending one again changes nothing", async () => {
  const a = await device();

  await register(a);

  const first = await push(a, [op("op-1", "progress", "lesson-a", progress(40)), op("op-2", "notes", "lesson-a", "primeira nota")]);

  assert.deepEqual(first.results.map((result) => [result.status, result.version]), [["APPLIED", 1], ["APPLIED", 1]]);
  assert.equal(first.applied, 2);
  assert.equal(first.headSeq, 2);
  assert.equal(first.resyncRequired, false);
  assert.deepEqual(first.changes.map((change) => change.seq), [1, 2]);

  const again = await push(a, [op("op-1", "progress", "lesson-a", progress(40))], 2);
  assert.equal(again.results[0].status, "DUPLICATE");
  assert.equal(again.headSeq, 2);
  assert.equal(again.applied, 0);

  const sequential = await push(a, [op("op-3", "progress", "lesson-a", progress(60), 1)], 2);
  assert.equal(sequential.results[0].status, "APPLIED");
  assert.equal(sequential.results[0].version, 2);

  const noop = await push(a, [op("op-4", "progress", "lesson-a", progress(60), 2)], 3);
  assert.equal(noop.results[0].status, "NOOP");
  assert.equal(noop.headSeq, 3);

  const snapshot = await a.client.snapshot();
  assert.deepEqual(snapshot.records.map((record) => `${record.section}/${record.key}@${record.version}`), ["notes/lesson-a@1", "progress/lesson-a@2"]);
  assert.equal(snapshot.watermark, 3);

  const feed = await a.client.changes(1, 1);
  assert.deepEqual(feed.changes.map((change) => change.seq), [2, 3]);
  assert.equal(feed.watermark, 3);
  assert.equal(feed.hasMore, false);

  assert.equal((await a.client.changes(99, 1)).resyncRequired, true, "ahead of the head");
  assert.equal((await a.client.changes(0, 7)).resyncRequired, true, "another epoch");
  assert.equal((await a.client.changes(3, 1)).changes.length, 0);

  const bad = await push(a, [op("op-5", "outra", "x", {}), op("op-6", "progress", "chave inválida!", progress(1)), op("op-7", "notes", "ok", 5)]);
  assert.deepEqual(bad.results.map((result) => result.status), ["REJECTED", "REJECTED", "REJECTED"]);
});

test("two devices of one account change different records and neither loses the other's work", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("a-1", "progress", "x", progress(10))]);

  const b = await device();
  const snapshot = await b.client.snapshot();

  assert.equal(snapshot.records.length, 1, "device B receives what A wrote");
  assert.notEqual(a.id, b.id);

  await push(b, [op("b-1", "progress", "y", progress(20))], snapshot.watermark);
  const fromA = await push(a, [op("a-2", "notes", "z", "nota do A")], 1);

  assert.ok(fromA.changes.some((change) => change.section === "progress" && change.key === "y"), "A's push also brings what B did");
  assert.equal((await b.client.snapshot()).records.length, 3);
});

test("two devices editing the same note: the stored text stays, both texts are kept, and a person decides", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("n-1", "notes", "lesson", "texto base")]);

  const b = await device();

  await b.client.snapshot();
  const fromA = await push(a, [op("n-2", "notes", "lesson", "texto do A", 1)], 1);

  assert.equal(fromA.results[0].status, "APPLIED");

  const fromB = await push(b, [op("n-3", "notes", "lesson", "texto do B", 1)], 1);
  const conflict = fromB.results[0];

  assert.equal(conflict.status, "CONFLICT");
  assert.ok(conflict.conflictId > 0);
  assert.equal(conflict.value, "texto do A");

  const open = await b.client.conflicts("DETECTED");

  assert.equal(open.length, 1);
  assert.deepEqual([open[0].section, open[0].key, open[0].rule, open[0].state], ["notes", "lesson", "MANUAL", "DETECTED"]);
  assert.equal(open[0].localValue, "texto do B");
  assert.equal(open[0].remoteValue, "texto do A");
  assert.equal(open[0].deviceId, b.id);
  assert.equal((await b.client.heartbeat({ watermark: 2, queueDepth: 0, state: "synced", appVersion: "test" })).pendingConflicts, 1);

  // The same record again: one conflict per record, never one per attempt.
  await push(b, [op("n-4", "notes", "lesson", "texto do B, de novo", 1)], 2);
  assert.equal((await b.client.conflicts("DETECTED")).length, 1);
  assert.equal((await b.client.conflicts("DETECTED"))[0].localValue, "texto do B, de novo");

  const merged = await b.client.resolve(open[0].id, { choice: "custom", value: "texto combinado" });

  assert.equal(merged.value, "texto combinado");
  assert.equal(merged.status, "APPLIED");
  assert.equal(merged.version, 3);
  assert.equal((await b.client.conflicts("DETECTED")).length, 0);
  assert.equal((await b.client.conflicts("RESOLVED")).length, 1);
  assert.equal((await a.client.heartbeat({ watermark: 3, queueDepth: 0, state: "synced", appVersion: "test" })).pendingConflicts, 0);
  assert.equal((await a.client.snapshot()).records.find((record) => record.key === "lesson").value, "texto combinado");
  await assert.rejects(() => b.client.resolve(open[0].id, { choice: "local" }), (error) => error.code === "NOT_FOUND");
  await assert.rejects(() => b.client.resolve(open[0].id, { choice: "custom", value: "   " }), (error) => error.code === "INVALID_DATA");

  const history = await b.client.history(null, 20);
  assert.ok(history.some((entry) => entry.kind === "conflict-detected"));
  assert.ok(history.some((entry) => entry.kind === "conflict-resolved"));
});

test("a note deleted on one device and edited on another is a conflict, not a loss", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("d-1", "notes", "lesson", "texto")]);

  const b = await device();

  await b.client.snapshot();
  await push(a, [op("d-2", "notes", "lesson", null, 1, "DELETE")], 1);

  const edited = await push(b, [op("d-3", "notes", "lesson", "editado no B", 1)], 1);

  assert.equal(edited.results[0].status, "CONFLICT");
  assert.equal((await b.client.conflicts("DETECTED"))[0].localValue, "editado no B");
});

test("concurrent progress and practice are settled by their rules, with the conflict recorded", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("r-1", "progress", "p", progress(30)), op("r-2", "practice", "e1", { correct: false, attempts: 1, score: 0, lastAnswer: "0", lastAttemptAt: "2026-01-01T10:00:00.000Z" })]);

  const b = await device();

  await b.client.snapshot();
  await push(a, [op("r-3", "progress", "p", progress(80), 1), op("r-4", "practice", "e1", { correct: true, attempts: 2, score: 10, lastAnswer: "1", lastAttemptAt: "2026-01-02T10:00:00.000Z" }, 1)], 2);

  const late = await push(b, [op("r-5", "progress", "p", progress(50), 1), op("r-6", "practice", "e1", { correct: false, attempts: 3, score: 0, lastAnswer: "2", lastAttemptAt: "2026-01-01T12:00:00.000Z" }, 1)], 2);
  const [merged, practice] = late.results;

  assert.equal(merged.status, "MERGED", "the highest progress won, not B's");
  assert.equal(merged.value.watchedPercent, 80);
  assert.equal(practice.status, "MERGED");
  assert.equal(practice.value.correct, true, "the newest attempt wins");
  assert.equal(practice.value.attempts, 3, "the larger count");
  assert.ok(merged.conflictId > 0);
  assert.deepEqual((await b.client.conflicts("RESOLVED")).map((item) => [item.rule, item.resolution]).sort(), [["HIGHEST_PROGRESS_WINS", "AUTO"], ["NEWEST_ATTEMPT_WINS", "AUTO"]]);
  assert.equal((await b.client.conflicts("DETECTED")).length, 0);
});

test("another account sees none of it, and its own data stays apart", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("s-1", "notes", "secret", "só meu")]);

  const intruder = await device();

  await register(intruder);

  const snapshot = await intruder.client.snapshot();

  assert.equal(snapshot.records.length, 0);
  assert.equal(snapshot.headSeq, 0);
  assert.equal((await intruder.client.changes(0, 1)).changes.length, 0);

  await push(intruder, [op("s-2", "notes", "secret", "outro texto")]);
  assert.equal((await intruder.client.snapshot()).records[0].value, "outro texto");
});

test("the storage provider assembles a snapshot from the records and replaces sections exactly on a restore", async () => {
  const a = await device();

  await register(a);
  assert.equal(await a.provider.loadSnapshot(), null, "a new account has no data");
  assert.equal((await a.provider.health()).status, "ok");

  const lesson = { currentTime: 10, duration: 100, watchedPercent: 10, status: "IN_PROGRESS" };
  const snapshot = {
    version: 1,
    createdAt: new Date().toISOString(),
    progress: { lastConceptId: "reflection", concepts: { reflection: lesson, array: { ...lesson, watchedPercent: 50, status: "IN_PROGRESS" } } },
    timeline: { lessons: [{ conceptId: "reflection", startedAt: "2026-02-01T10:00:00.000Z" }] },
    reviews: { schedule: {}, history: {} },
    practice: { results: {} },
    notes: { concepts: { reflection: "minha nota", array: "outra" } },
  };

  await a.provider.saveSnapshot(snapshot);

  const loaded = await a.provider.loadSnapshot();

  assert.equal(loaded.progress.lastConceptId, "reflection");
  assert.deepEqual(Object.keys(loaded.progress.concepts).sort(), ["array", "reflection"]);
  assert.equal(loaded.notes.concepts.reflection, "minha nota");
  assert.equal(loaded.timeline.lessons[0].startedAt, "2026-02-01T10:00:00.000Z");

  // A restore of a smaller backup removes what it does not hold (an explicit replacement, no merge).
  await a.provider.saveSnapshot({ ...snapshot, progress: { lastConceptId: null, concepts: { reflection: lesson } }, notes: { concepts: {} }, timeline: { lessons: [] } });

  const replaced = await a.provider.loadSnapshot();

  assert.deepEqual(Object.keys(replaced.progress.concepts), ["reflection"]);
  assert.deepEqual(replaced.notes.concepts, {});
  assert.equal(replaced.progress.lastConceptId, null);
});

test("diagnostics report the cursor, the counts and every device of the account", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("g-1", "progress", "g", progress(5)), op("g-2", "notes", "g", "x")]);
  await a.client.heartbeat({ watermark: 2, queueDepth: 3, state: "pending", appVersion: "t", lastError: "SERVER_UNREACHABLE" });

  const b = await device();

  await b.client.snapshot();

  const report = await b.client.diagnostics();

  assert.equal(report.currentDeviceId, b.id);
  assert.equal(report.headSeq, 2);
  assert.equal(report.records, 2);
  assert.equal(report.changes, 2);
  assert.equal(report.devicesCount, 2);
  assert.deepEqual(report.devices.map((item) => item.current).sort(), [false, true]);
  assert.equal(report.devices.find((item) => item.deviceId === a.id).lastError, "SERVER_UNREACHABLE");
  assert.equal((await b.client.history(a.id, 5)).length > 0, true);
});

test("learning events are stored once, whatever the retries, and the focus total is a sum", async () => {
  const a = await device();

  await register(a);

  const events = [
    { id: "ev-1", eventType: "SESSION_FOCUS_TICK", conceptId: "reflection", occurredAt: "2026-12-10T10:00:00.000Z", payload: { seconds: 60 } },
    { id: "ev-2", eventType: "SESSION_FOCUS_TICK", conceptId: "reflection", occurredAt: "2026-12-10T10:01:00.000Z", payload: { seconds: 45 } },
    { id: "ev-3", eventType: "NOTE_TAKEN", conceptId: "reflection", occurredAt: "2026-12-10T10:02:00.000Z", payload: {} },
  ];

  assert.equal((await a.events.sendEventsToFirestore(events)).accepted, 3);
  await a.events.sendEventsToFirestore(events);
  assert.equal(await a.events.focusTotalFromFirestore(), 105);

  await a.accounts.signOutOfFirebase();
  await assert.rejects(() => a.events.sendEventsToFirestore(events), (error) => error.code === "UNAUTHENTICATED");
  await assert.rejects(() => a.client.snapshot(), (error) => error.code === "UNAUTHENTICATED");
});
