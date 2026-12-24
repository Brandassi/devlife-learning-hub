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

async function register(d, name = unique()) {
  const email = `${name}@example.test`;

  await d.accounts.registerWithFirebase({ firstName: "Teste", lastName: name, username: `u${name}`, phone: "11 99999-0000", email, password: "senha-forte-1" });

  return { email, uid: d.firebase.getFirebase().auth.currentUser.uid };
}

const watched = (videoId, coverage, percent, status = "IN_PROGRESS") => ({ currentTime: 300, duration: 1000, watchedPercent: percent, status, video: { source: "youtube", id: videoId, coverage } });

test("the YouTube progress of a lesson is saved per account, concept and video, and travels between devices", async () => {
  const a = await device();

  await register(a);

  const saved = watched("NZDzuve7kho", [[0, 300]], 30);

  await push(a, [op("yt-1", "progress", "introducao", saved)]);

  const b = await device();
  const fromServer = (await b.provider.loadProgress()).concepts.introducao;

  assert.deepEqual(fromServer.video, { source: "youtube", id: "NZDzuve7kho", coverage: [[0, 300]] }, "another device receives the video and what was watched of it");
  assert.equal(fromServer.watchedPercent, 30);

  // A later checkpoint of the same video, from the same base: only the new stretch changes.
  const next = watched("NZDzuve7kho", [[0, 600]], 60);
  const answer = await push(b, [op("yt-2", "progress", "introducao", next, 1)], 1);

  assert.equal(answer.results[0].status, "APPLIED");
  assert.deepEqual((await a.provider.loadProgress()).concepts.introducao.video.coverage, [[0, 600]]);
});

test("another account sees none of it, and the same lesson in that account starts empty", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("yt-a", "progress", "hello-world", watched("VZN92ksvQM0", [[0, 500]], 50))]);

  await a.accounts.signOutOfFirebase();

  const b = await device();

  await register(b);

  const theirs = await b.provider.loadProgress();

  assert.ok(!theirs || !theirs.concepts["hello-world"], "the other account has no progress of the lesson");

  await push(b, [op("yt-b", "progress", "hello-world", watched("VZN92ksvQM0", [[0, 100]], 10))]);
  assert.equal((await b.provider.loadProgress()).concepts["hello-world"].watchedPercent, 10, "the first account's 50% never leaks into this one");
});

test("two devices watched different stretches of the same video: the coverage is joined by the merge rules", async () => {
  const a = await device();

  await register(a);
  await push(a, [op("m-1", "progress", "variaveis-e-sintaxe", watched("jLbnH968gtk", [[0, 100]], 10))]);

  const b = await device();

  await b.client.snapshot();

  const fromA = await push(a, [op("m-2", "progress", "variaveis-e-sintaxe", watched("jLbnH968gtk", [[0, 400]], 40), 1)], 1);
  const fromB = await push(b, [op("m-3", "progress", "variaveis-e-sintaxe", watched("jLbnH968gtk", [[500, 1000]], 50), 1)], 1);

  assert.equal(fromA.results[0].status, "APPLIED");
  assert.equal(fromB.results[0].status, "MERGED");

  const merged = (await a.provider.loadProgress()).concepts["variaveis-e-sintaxe"];

  assert.deepEqual(merged.video.coverage, [[0, 400], [500, 1000]]);
});
