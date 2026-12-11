import assert from "node:assert/strict";
import test from "node:test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createServer } from "vite";
import { grantRole } from "../scripts/firebase/grantRole.mjs";
import { writeGovernance } from "../scripts/firebase/migrateFromMysql.mjs";

// Governance and War Room records on Firestore (docs/governance.md), against the real emulators: what a learner did is
// kept per account, decides like the Java bridge (older copies never win, clearings leave tombstones, the streak is
// joined), the learner's leader can read it and another learner cannot.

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
const firebase = await vite.ssrLoadModule("/src/platform/firebase/firebaseApp.ts");
const governance = await vite.ssrLoadModule("/src/persistence/firestore/firestoreGovernance.ts");
const transport = governance.firestoreGovernanceTransport;

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

async function person(label) {
  const name = `${label}${unique()}`;
  const email = `${name}@example.test`;

  await accounts.registerWithFirebase({ firstName: label, lastName: "Teste", username: name, phone: "11 99999-0000", email, password: "senha-forte-1" });

  return { email, uid: firebase.getFirebase().auth.currentUser.uid };
}

const signInAs = (email) => accounts.signInWithFirebase(email, "senha-forte-1", false);
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const decision = (requestId, status, decidedAt, attempts = 1, auditorNotes = []) => ({ requestId, status, attempts, auditorNotes, decidedAt });

test("decisions are kept per account, an older copy never wins and a newer one does", async () => {
  await person("Ana");

  const first = await transport.push("inbox", [decision("req-1", "CHANGES_REQUESTED", minutesAgo(30), 1, ["falta o header"])], []);

  assert.equal(first.records.length, 1);
  assert.equal(first.records[0].status, "CHANGES_REQUESTED");
  assert.deepEqual(first.records[0].auditorNotes, ["falta o header"]);

  const stale = await transport.push("inbox", [decision("req-1", "APPROVED", minutesAgo(60), 3)], []);

  assert.equal(stale.records[0].status, "CHANGES_REQUESTED", "a device that was offline does not overwrite a newer decision");
  assert.equal(stale.records[0].attempts, 1);

  const newer = await transport.push("inbox", [decision("req-1", "APPROVED", minutesAgo(5), 2)], []);

  assert.equal(newer.records[0].status, "APPROVED");
  assert.equal(newer.records[0].attempts, 2);

  const same = await transport.push("inbox", [decision("req-1", "APPROVED", minutesAgo(5), 2)], []);

  assert.equal(same.records.length, 1, "sending the same batch twice changes nothing");
  assert.equal((await transport.pull("inbox", firebase.getFirebase().auth.currentUser.uid)).records.length, 1);
});

test("clearing leaves a tombstone: the older copy cannot come back, a newer decision can", async () => {
  await person("Bia");

  await transport.push("audits", [{ contractId: "contrato-a", attempts: 2, auditedAt: minutesAgo(40) }, { contractId: "contrato-b", attempts: 1, auditedAt: minutesAgo(35) }], []);

  const cleared = await transport.push("audits", [], [{ id: "contrato-a", removedAt: minutesAgo(10) }]);

  assert.deepEqual(cleared.records.map((record) => record.contractId), ["contrato-b"]);
  assert.deepEqual(cleared.removed.map((entry) => entry.id), ["contrato-a"]);

  const sentBack = await transport.push("audits", [{ contractId: "contrato-a", attempts: 2, auditedAt: minutesAgo(40) }], []);

  assert.deepEqual(sentBack.records.map((record) => record.contractId), ["contrato-b"], "a second device holding an older copy cannot bring it back");

  const again = await transport.push("audits", [{ contractId: "contrato-a", attempts: 1, auditedAt: minutesAgo(1) }], []);

  assert.deepEqual(again.records.map((record) => record.contractId).sort(), ["contrato-a", "contrato-b"], "a decision made after the clearing is new");

  const older = await transport.push("audits", [], [{ id: "contrato-b", removedAt: minutesAgo(90) }]);

  assert.ok(older.records.some((record) => record.contractId === "contrato-b"), "a clearing older than the stored record does not delete it");
});

test("incident resolutions travel with the streak, and two devices' runs are joined, never shortened", async () => {
  await person("Caio");

  const today = new Date().toISOString().slice(0, 10);
  const day = (offset) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  const resolution = { incidentId: "inc-1", selectedOption: "opcao-b", isCorrect: true, attempts: 1, resolvedAt: minutesAgo(15) };
  const first = await transport.push("incidents", [resolution], [], { streak: { currentStreak: 3, lastDateUtc: today } });

  assert.equal(first.records[0].isCorrect, true);
  assert.deepEqual([first.payload.streak.currentStreak, first.payload.streak.lastDateUtc], [3, today]);

  // Another device knows only the last two days: it cannot shorten the run another reported.
  const shorter = await transport.push("incidents", [], [], { streak: { currentStreak: 2, lastDateUtc: today } });

  assert.equal(shorter.payload.streak.currentStreak, 3);

  // A run that ends the day before and touches the stored one is the same run: the union.
  const touching = await transport.push("incidents", [], [], { streak: { currentStreak: 2, lastDateUtc: day(3) } });

  assert.equal(touching.payload.streak.currentStreak, 5);
  assert.equal(touching.payload.streak.lastDateUtc, today);
});

test("an invalid record refuses the whole sync, as the bridge does", async () => {
  await person("Dani");

  await assert.rejects(() => transport.push("inbox", [decision("ok-1", "APPROVED", minutesAgo(2)), decision("ruim", "TALVEZ", minutesAgo(2))], []), (error) => error.code === "INVALID_DATA");
  await assert.rejects(() => transport.push("inbox", [decision("futuro", "APPROVED", new Date(Date.now() + 3_600_000).toISOString())], []), (error) => error.code === "INVALID_DATA");
  await assert.rejects(() => transport.push("incidents", [{ incidentId: "i", selectedOption: "a", isCorrect: "sim", resolvedAt: minutesAgo(1) }], []), (error) => error.code === "INVALID_DATA");
  assert.equal((await transport.pull("inbox", firebase.getFirebase().auth.currentUser.uid)).records.length, 0, "nothing of the invalid sync was kept");
});

test("another learner reads nothing of mine, and the rules themselves refuse an older copy and a bad shape", async () => {
  const eva = await person("Eva");

  await transport.push("activities", [{ id: "linter-run", observedAt: minutesAgo(3) }], []);
  await accounts.signOutOfFirebase();

  const fabio = await person("Fabio");

  await assert.rejects(() => transport.pull("activities", eva.uid), (error) => error.code === "FORBIDDEN");
  assert.equal((await transport.pull("activities", fabio.uid)).records.length, 0);

  // Straight to Firestore, without the app's checks: the rules still hold.
  const { db } = firebase.getFirebase();
  const { doc, setDoc } = await vite.ssrLoadModule("firebase/firestore");

  await assert.rejects(() => setDoc(doc(db, "users", eva.uid, "govRecords", "activities__x"), { channel: "activities", key: "x", moment: minutesAgo(1) }), (error) => error.code === "permission-denied");
  await assert.rejects(() => setDoc(doc(db, "users", fabio.uid, "govRecords", "inbox__x"), { channel: "inbox", key: "x", moment: minutesAgo(1), status: "OUTRO", attempts: 1, auditorNotes: [] }), (error) => error.code === "permission-denied");
  await assert.rejects(() => setDoc(doc(db, "users", fabio.uid, "govRecords", "inbox__y"), { channel: "inbox", key: "y", moment: "ontem", status: "APPROVED", attempts: 1, auditorNotes: [] }), (error) => error.code === "permission-denied");
  await setDoc(doc(db, "users", fabio.uid, "govRecords", "inbox__ok"), { channel: "inbox", key: "ok", moment: "2026-12-01T10:00:00.000Z", status: "APPROVED", attempts: 1, auditorNotes: [] });
  await assert.rejects(() => setDoc(doc(db, "users", fabio.uid, "govRecords", "inbox__ok"), { channel: "inbox", key: "ok", moment: "2026-11-01T10:00:00.000Z", status: "CHANGES_REQUESTED", attempts: 1, auditorNotes: [] }), (error) => error.code === "permission-denied");
});

test("a manager reads a collaborator's records; a moderator and a student do not", async () => {
  const gina = await person("Gina");

  await transport.push("inbox", [decision("req-9", "APPROVED", minutesAgo(8))], []);
  await accounts.signOutOfFirebase();

  const chefe = await person("Chefe");
  const moderadora = await person("Moda");

  await grantRole({ auth: adminAuth, db: adminDb, email: chefe.email, role: "MANAGER" });
  await grantRole({ auth: adminAuth, db: adminDb, email: moderadora.email, role: "MODERATOR" });

  await signInAs(moderadora.email);
  await assert.rejects(() => transport.pull("inbox", gina.uid), (error) => error.code === "FORBIDDEN");

  await signInAs(chefe.email);
  const seen = await transport.pull("inbox", gina.uid);

  assert.deepEqual(seen.records.map((record) => [record.requestId, record.status]), [["req-9", "APPROVED"]]);

  // A sync always writes the signed-in user's own records; a leader cannot write a collaborator's.
  await transport.push("inbox", [decision("req-9", "CHANGES_REQUESTED", minutesAgo(1))], []);
  assert.equal((await transport.pull("inbox", gina.uid)).records[0].status, "APPROVED");

  const { db } = firebase.getFirebase();
  const { doc, setDoc } = await vite.ssrLoadModule("firebase/firestore");

  await assert.rejects(() => setDoc(doc(db, "users", gina.uid, "govRecords", "inbox__req-9"), { channel: "inbox", key: "req-9", moment: new Date().toISOString(), status: "CHANGES_REQUESTED", attempts: 1, auditorNotes: [] }), (error) => error.code === "permission-denied");
});

test("what the MySQL migration writes is read back by the app exactly as the bridge answered, and keeps its tombstones", async () => {
  const hugo = await person("Hugo");
  const entry = {
    governance: [
      { userId: "x", channel: "inbox", key: "REQ-1", moment: "2026-11-30T17:52:12.006Z", status: "CHANGES_REQUESTED", attempts: 2, auditorNotes: ["a", "b"] },
      { userId: "x", channel: "incidents", key: "INC-1", moment: "2026-12-02T10:00:00.000Z", selectedOption: "opt-a", isCorrect: true, attempts: 1 },
      { userId: "x", channel: "audits", key: "contrato-1", moment: "2026-12-03T10:00:00.000Z", attempts: 3 },
      { userId: "x", channel: "activities", key: "linter-run", moment: "2026-12-04T10:00:00.000Z" },
    ],
    tombstones: [{ userId: "x", channel: "inbox", key: "REQ-OLD", removedAt: "2026-12-01T00:00:00.000Z" }],
    streak: { userId: "x", currentStreak: 4, lastDateUtc: "2026-12-10", updatedAt: "2026-12-10T17:29:20.894Z" },
  };

  await writeGovernance(adminDb, adminDb.collection("users").doc(hugo.uid), entry);
  await writeGovernance(adminDb, adminDb.collection("users").doc(hugo.uid), entry);

  const inbox = await transport.pull("inbox", hugo.uid);

  assert.deepEqual(inbox.records, [{ requestId: "REQ-1", status: "CHANGES_REQUESTED", attempts: 2, auditorNotes: ["a", "b"], decidedAt: "2026-11-30T17:52:12.006Z" }]);
  assert.deepEqual(inbox.removed, [{ id: "REQ-OLD", removedAt: "2026-12-01T00:00:00.000Z" }]);

  const incidents = await transport.pull("incidents", hugo.uid);

  assert.deepEqual(incidents.records, [{ incidentId: "INC-1", selectedOption: "opt-a", isCorrect: true, attempts: 1, resolvedAt: "2026-12-02T10:00:00.000Z" }]);
  assert.deepEqual([incidents.payload.streak.currentStreak, incidents.payload.streak.lastDateUtc], [4, "2026-12-10"]);
  assert.deepEqual((await transport.pull("audits", hugo.uid)).records, [{ contractId: "contrato-1", attempts: 3, auditedAt: "2026-12-03T10:00:00.000Z" }]);
  assert.deepEqual((await transport.pull("activities", hugo.uid)).records, [{ id: "linter-run", observedAt: "2026-12-04T10:00:00.000Z" }]);

  // A device that still holds an older copy of what was cleared before the migration cannot bring it back.
  const sentBack = await transport.push("inbox", [decision("REQ-OLD", "APPROVED", "2026-11-20T00:00:00.000Z")], []);

  assert.deepEqual(sentBack.records.map((record) => record.requestId), ["REQ-1"]);
});
