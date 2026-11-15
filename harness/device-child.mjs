// One simulated device: a Node process that runs the app's REAL persistence and stores (syncService, the
// progress and notes services, local ownership) against a fake browser, talking to a real bridge.
//
// The parent (harness/lib/device.mjs) drives it with JSON lines on stdin and reads JSON lines on stdout:
//   {"id":1,"cmd":"study","args":{...}}  ->  {"id":1,"ok":true,"result":...}
// Each device has its own localStorage, its own timers and its own module instances, exactly like two browsers.

import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "frontend");
// Vite lives with the frontend's dependencies, not with the harness.
const { createServer } = await import(pathToFileURL(createRequire(path.join(FRONTEND, "package.json")).resolve("vite")).href);
const options = JSON.parse(process.argv[2] ?? "{}");
const apiUrl = options.apiUrl;

// The fake browser ----------------------------------------------------------------------------------------------------

class MemoryStorage {
  map = new Map(Object.entries(options.storage ?? {}));
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
  dump() { return Object.fromEntries(this.map); }
}

const storage = new MemoryStorage();
const windowTarget = new EventTarget();
const counters = { reloads: 0, requests: 0, failedRequests: 0 };

const fakeWindow = {
  localStorage: storage,
  sessionStorage: new MemoryStorage(),
  addEventListener: (...args) => windowTarget.addEventListener(...args),
  removeEventListener: (...args) => windowTarget.removeEventListener(...args),
  dispatchEvent: (event) => windowTarget.dispatchEvent(event),
  setInterval: (...args) => setInterval(...args),
  clearInterval: (...args) => clearInterval(...args),
  setTimeout: (...args) => setTimeout(...args),
  clearTimeout: (...args) => clearTimeout(...args),
  location: { origin: "http://harness.local", href: "http://harness.local/", reload: () => { counters.reloads += 1; } },
  navigator: { onLine: true, userAgent: options.userAgent ?? "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36", platform: "Linux x86_64", language: "pt-BR" },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};

const documentTarget = new EventTarget();

fakeWindow.window = fakeWindow;
globalThis.window = fakeWindow;
globalThis.localStorage = storage;
globalThis.location = fakeWindow.location;
globalThis.document = Object.assign(documentTarget, { visibilityState: "visible", hidden: false, cookie: "" });
Object.defineProperty(globalThis, "navigator", { value: fakeWindow.navigator, configurable: true });

// Count the requests this device makes, so scenarios can reason about traffic.
const realFetch = globalThis.fetch;

let networkUp = true;

globalThis.fetch = async (...args) => {
  counters.requests += 1;

  if (!networkUp) {
    counters.failedRequests += 1;
    throw new TypeError("fetch failed (the harness took this device's network down)");
  }

  try {
    return await realFetch(...args);
  } catch (error) {
    counters.failedRequests += 1;
    throw error;
  }
};

// The app, loaded through Vite so the TypeScript sources run as they are -----------------------------------------------

process.env.VITE_STORAGE_MODE = "hybrid";
process.env.VITE_STORAGE_API_URL = apiUrl;
// A heartbeat every 2 s keeps the scenarios short; production uses 15 s (DEVLIFE_HARNESS_HEARTBEAT_MS=15000 to check).
// The learning events are flushed every second here (15 s in production).
process.env.VITE_EVENTS_FLUSH_MS = options.eventsFlushMs ?? "1000";
process.env.VITE_SYNC_HEARTBEAT_MS = options.heartbeatMs ?? process.env.DEVLIFE_HARNESS_HEARTBEAT_MS ?? "2000";
if (options.engine) {
  process.env.VITE_SYNC_ENGINE = options.engine;
}

const vite = await createServer({
  root: FRONTEND,
  configFile: false,
  envDir: path.join(FRONTEND, "..", "harness"),
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  ssr: { noExternal: true },
});

const load = (file) => vite.ssrLoadModule(file);
const ownership = await load("/src/platform/ownership/localOwnership.ts");
const requestAuth = await load("/src/persistence/requestAuth.ts");
const sync = await load("/src/persistence/syncService.ts");
const progress = await load("/src/services/progressService.ts");
const notes = await load("/src/services/conceptNotesService.ts");
const generated = await load("/src/services/generatedData.ts");
const localProviders = await load("/src/persistence/providers.ts");
const noteConflicts = await load("/src/platform/sync/noteConflicts.ts");
const learningEvents = await load("/src/persistence/learningEventDispatcher.ts");
const practice = await load("/src/services/practiceService.ts");
const exerciseService = await load("/src/services/exerciseService.ts");
const reviews = await load("/src/services/reviewService.ts");

let session = null;

const commands = {
  concepts: ({ count = 5 }) => generated.concepts.slice(0, count).map((concept) => concept.id),

  // Signs in against the bridge like the login page does, then binds the browser's data to the user.
  async login({ identifier, password, deviceId, deviceName }) {
    const headers = { "Content-Type": "application/json", "X-DevLife-Device": deviceId, "X-DevLife-Device-Name": encodeURIComponent(deviceName) };
    const response = await fetch(`${apiUrl}/api/auth/login`, { method: "POST", headers, body: JSON.stringify({ identifier, password, remember: false }) });
    const body = await response.json();

    if (!response.ok) {
      throw new Error(`login failed: ${response.status} ${JSON.stringify(body)}`);
    }

    session = { token: body.token, user: body.user, deviceId, deviceName };
    ownership.bindLocalDataToUser({ id: body.user.id, role: body.user.role, createdBy: body.user.createdBy ?? null }, storage);
    requestAuth.setRequestAuth({
      headers: () => ({ Authorization: `Bearer ${session.token}`, "X-DevLife-Device": session.deviceId, "X-DevLife-Device-Name": encodeURIComponent(session.deviceName) }),
      onRejected: () => { counters.rejected = (counters.rejected ?? 0) + 1; },
    });

    return { userId: body.user.id, role: body.user.role };
  },

  // The app starting: MySQL's data is loaded first, then the periodic check runs.
  async start() {
    await sync.startPersistence();
    learningEvents.startLearningEvents();

    return sync.getSyncStatus();
  },

  // The learner plays a lesson up to `percent`.
  study({ conceptId, percent, duration = 600 }) {
    progress.recordVideoProgress(conceptId, (duration * percent) / 100, duration);
    progress.flushProgress();

    return commands.progress({});
  },

  note({ conceptId, text }) {
    notes.saveNotes(conceptId, text);

    return notes.loadNotes(conceptId);
  },

  readNote: ({ conceptId }) => notes.loadNotes(conceptId),

  // What this device holds right now, as the app would show it.
  async progress() {
    sync.flushStores();

    const snapshot = await localProviders.localProvider.loadSnapshot();

    return Object.fromEntries(Object.entries(snapshot?.progress.concepts ?? {}).map(([id, record]) => [id, { status: record.status, percent: record.watchedPercent }]));
  },

  async snapshot() {
    sync.flushStores();

    return localProviders.localProvider.loadSnapshot();
  },

  status: () => ({ ...sync.getSyncStatus(), counters, reloads: counters.reloads, diagnostics: sync.getSyncDiagnostics() }),

  // This device alone loses (or regains) its network; the bridge and the other devices are unaffected.
  setNetwork({ up }) {
    networkUp = up;

    return up;
  },

  // Forces what "go offline" does in a browser, for fault injection.
  setOnline({ online }) {
    fakeWindow.navigator.onLine = online;
    windowTarget.dispatchEvent(new Event(online ? "online" : "offline"));

    return online;
  },

  // Lets the app "see" another tab's or device's write, as the storage event of a real browser would.
  hide() {
    documentTarget.visibilityState = "hidden";
    documentTarget.dispatchEvent(new Event("visibilitychange"));
    documentTarget.visibilityState = "visible";
  },

  // The conflicts of notes the server has open for this user, as this device would list them.
  openConflicts: () => sync.refreshConflicts(),

  // What the person presses in the inspector: mine / theirs / custom (with the merged text). The side mapping is the
  // app's own (noteConflicts.viewOf), so a wrong mapping would show up here as the wrong text winning.
  async resolveConflict({ key, pick, value }) {
    const open = await sync.refreshConflicts();
    const conflict = open.find((item) => item.key === key);

    if (!conflict) {
      throw new Error(`no open conflict for ${key}`);
    }

    const view = noteConflicts.viewOf(conflict, session.deviceId);
    const choice = pick === "mine" ? view.chooseMine : pick === "theirs" ? view.chooseTheirs : "custom";
    const outcome = await sync.resolveNoteConflict(conflict, choice, pick === "custom" ? value : undefined);

    return { outcome, choice, mine: view.mine, theirs: view.theirs };
  },

  // Learning events: what the app's own services record, the queue and the flush.
  submitExercise() {
    const concept = generated.concepts.find((item) => exerciseService.getExercisesByConceptId(item.id).length > 0);
    const exercise = exerciseService.getExercisesByConceptId(concept.id)[0];

    practice.submitAnswer(exercise, "__certainly-wrong__");

    return { conceptId: concept.id, exerciseId: exercise.id };
  },
  completeReview: ({ conceptId, correct, total }) => reviews.completeReview(conceptId, { correct, total }),
  recordEvent: (input) => learningEvents.recordLearningEvent(input),
  flushEvents: () => learningEvents.flushLearningEvents(),
  eventStats: () => learningEvents.getLearningEventStats(),
  eventSummary: ({ since }) => learningEvents.fetchLearningSummary(since),

  forceFullSync: () => sync.forceFullSync(),
  syncDiagnostics: () => sync.getSyncDiagnostics(),
  dumpStorage: () => storage.dump(),
  token: () => session?.token ?? null,
  stop: async () => { await vite.close(); setTimeout(() => process.exit(0), 50); return true; },
};

const lines = createInterface({ input: process.stdin });

process.stdout.write(`${JSON.stringify({ ready: true })}\n`);

lines.on("line", async (line) => {
  let message;

  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  try {
    const result = await commands[message.cmd]?.(message.args ?? {});

    process.stdout.write(`${JSON.stringify({ id: message.id, ok: true, result })}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ id: message.id, ok: false, error: String(error?.stack ?? error) })}\n`);
  }
});

lines.on("close", () => process.exit(0));
