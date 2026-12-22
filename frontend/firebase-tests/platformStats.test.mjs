import assert from "node:assert/strict";
import test from "node:test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createServer } from "vite";
import { grantRole } from "../scripts/firebase/grantRole.mjs";

// The platform statistics (summary and analytics) counted from Cloud Firestore, as an administrator sees them, and what
// a student is not allowed to see.

process.env.VITE_STORAGE_MODE = "firebase";
process.env.VITE_FIREBASE_USE_EMULATORS = "true";

const maps = { local: new Map(), session: new Map() };
const store = (map) => ({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } });
const noop = () => undefined;
globalThis.window = { localStorage: store(maps.local), sessionStorage: store(maps.session), location: { hostname: "127.0.0.1", origin: "http://127.0.0.1:5173", reload: noop, assign: noop }, addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true, setTimeout, clearTimeout, setInterval: () => 0 };
globalThis.document = { addEventListener: noop, visibilityState: "visible", createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), createTextNode: () => ({}), head: { appendChild: noop }, body: { appendChild: noop }, getElementsByTagName: () => [] };

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
test.after(async () => {
  await vite.close();
  setTimeout(() => process.exit(), 200).unref();
});

const admin = getApps()[0] ?? initializeApp({ projectId: "demo-devlife" });
const adminAuth = getAuth(admin);
const adminDb = getFirestore(admin);

const accounts = await vite.ssrLoadModule("/src/platform/auth/firebaseAuthService.ts");
const apiModule = await vite.ssrLoadModule("/src/platform/auth/authClient.ts");
const firebase = await vite.ssrLoadModule("/src/platform/firebase/firebaseApp.ts");

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

async function person(label) {
  const name = `${label}${unique()}`;
  const email = `${name}@example.test`;

  await accounts.registerWithFirebase({ firstName: label, lastName: "Teste", username: name, phone: "11 99999-0000", email, password: "senha-forte-1" });

  return { email, uid: firebase.getFirebase().auth.currentUser.uid };
}

const record = (uid, section, key, value) => adminDb.collection("users").doc(uid).collection("records").doc(`${section}__${encodeURIComponent(key)}`).set({ section, key, version: 1, deleted: false, valueJson: JSON.stringify(value), deviceId: "t", openConflictId: null, updatedAt: new Date().toISOString() });
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString();

test("the platform summary and analytics are counted from the accounts and the learners' records, and a student cannot ask", async () => {
  // Other tests share the emulator: the figures are compared with what was there before this test seeded anything.
  const adm = await person("Adm");

  await grantRole({ auth: adminAuth, db: adminDb, email: adm.email, role: "ADMIN" });
  await accounts.signInWithFirebase(adm.email, "senha-forte-1", false);

  const before = { summary: await apiModule.api("platform/summary"), analytics: await apiModule.api("platform/analytics") };
  const aluna = await person("Aluna");
  const aluno = await person("Aluno");
  const chefe = await person("Chefe");

  await grantRole({ auth: adminAuth, db: adminDb, email: chefe.email, role: "MANAGER" });

  await record(aluna.uid, "progress", "@last", { conceptId: "a" });
  await record(aluna.uid, "progress", "a", { status: "COMPLETED", duration: 100, currentTime: 100, watchedPercent: 100 });
  await record(aluna.uid, "progress", "b", { status: "IN_PROGRESS", duration: 100, currentTime: 10, watchedPercent: 10 });
  await record(aluna.uid, "timeline", "a", { startedAt: daysAgo(2), completedAt: daysAgo(1) });
  await record(aluna.uid, "timeline", "old", { startedAt: daysAgo(40), completedAt: daysAgo(39) });
  await record(aluno.uid, "progress", "a", { status: "COMPLETED", duration: 100, currentTime: 100, watchedPercent: 100 });
  await record(aluno.uid, "practice", "a-1", { score: 10, correct: true, attempts: 1 });
  await record(aluno.uid, "notes", "a", "nota");
  await adminDb.collection("users").doc(aluno.uid).collection("events").doc("e1").set({ eventType: "LESSON_STARTED", conceptId: "a", occurredAt: daysAgo(1), payload: {}, focusSeconds: 0 });

  await accounts.signInWithFirebase(aluna.email, "senha-forte-1", false);
  await assert.rejects(() => apiModule.api("platform/summary"), (error) => error.code === "FORBIDDEN");
  await assert.rejects(() => apiModule.api("platform/analytics"), (error) => error.code === "FORBIDDEN");

  await accounts.signInWithFirebase(adm.email, "senha-forte-1", false);

  const summary = await apiModule.api("platform/summary");
  const grew = (now, was) => now - was;

  assert.deepEqual(
    [grew(summary.users.total, before.summary.users.total), grew(summary.users.students, before.summary.users.students), grew(summary.users.managers, before.summary.users.managers), grew(summary.users.active, before.summary.users.active)],
    [3, 2, 1, 3],
  );
  assert.deepEqual([grew(summary.learning.completedLessons, before.summary.learning.completedLessons), grew(summary.learning.inProgressLessons, before.summary.learning.inProgressLessons)], [2, 1]);

  const analytics = await apiModule.api("platform/analytics");

  assert.deepEqual(Object.fromEntries(Object.keys(analytics.rows).map((key) => [key, grew(analytics.rows[key], before.analytics.rows[key])])), { progress: 3, timeline: 2, practice: 1, reviews: 0, events: 1 });
  assert.equal("notes" in analytics.rows, false, "personal notes are not exposed in aggregate analytics");
  assert.equal(grew(analytics.completedConcepts, before.analytics.completedConcepts), 2, "every lesson with a completion moment counts");

  const byDay = new Map(analytics.timelineByDay.filter((row) => row.type === "lesson_completed").map((row) => [row.day, row.total]));

  assert.ok(byDay.get(daysAgo(1).slice(0, 10)) >= 1);
  assert.equal([...byDay.keys()].some((day) => day === daysAgo(39).slice(0, 10)), false, "only the last 14 days are listed");
});
