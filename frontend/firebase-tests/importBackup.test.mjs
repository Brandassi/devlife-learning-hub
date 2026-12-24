import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { importBackup, readBackup } from "../scripts/firebase/importBackup.mjs";

// The migration tool, against the emulators: a backup file into one named account, dry run first, nothing overwritten.

const app = getApps()[0] ?? initializeApp({ projectId: "demo-devlife" });
const auth = getAuth(app);
const db = getFirestore(app);
const example = readFileSync(new URL("../../docs/examples/devlife-backup-example.json", import.meta.url), "utf8");

let counter = 0;
async function account() {
  const email = `migra${Date.now().toString(36)}${(counter += 1)}@example.test`;
  const user = await auth.createUser({ email, password: "senha-forte-1" });

  await db.collection("users").doc(user.uid).set({ firstName: "Migra", lastName: "", username: "", phone: "", email, role: "STUDENT", status: "ACTIVE", createdBy: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), lastLoginAt: null });

  return { email, uid: user.uid };
}

const live = async (uid) => {
  const page = await db.collection("users").doc(uid).collection("records").get();

  return new Map(page.docs.map((doc) => [doc.id, doc.data()]));
};

test("the file is validated as the app validates a restore, and a broken one is refused", async () => {
  const { parsed, records } = await readBackup(example);

  assert.ok(records.length > 0);
  assert.ok(records.every((record) => record.section !== "mastery"), "mastery is derived, never imported");
  assert.ok(parsed.summary.conceptsCompleted >= 0);

  await assert.rejects(() => readBackup("isto não é json"), (error) => error.code === "CORRUPT_BACKUP");
  await assert.rejects(() => readBackup(JSON.stringify({ version: 99 })), (error) => ["UNSUPPORTED_VERSION", "INVALID_STRUCTURE", "MISSING_SECTION"].includes(error.code));
});

test("a dry run changes nothing; applying creates the records and the feed; applying again changes nothing", async () => {
  const { uid, email } = await account();
  const { records } = await readBackup(example);

  const dry = await importBackup({ auth, db, email, records });

  assert.equal(dry.applied, false);
  assert.equal(dry.create.length, records.length);
  assert.equal((await live(uid)).size, 0, "nothing was written");

  const done = await importBackup({ auth, db, email, records, apply: true });

  assert.equal(done.applied, true);
  assert.equal(done.written, records.length);

  const stored = await live(uid);

  assert.equal(stored.size, records.length);
  assert.ok([...stored.values()].every((record) => record.version === 1 && record.deviceId === "import" && record.deleted === false));

  const cursor = (await db.collection("users").doc(uid).collection("sync").doc("cursor").get()).data();
  const feed = await db.collection("users").doc(uid).collection("changes").get();

  assert.equal(cursor.headSeq, records.length);
  assert.equal(feed.size, records.length);

  const again = await importBackup({ auth, db, email, records, apply: true });

  assert.equal(again.written, 0);
  assert.equal(again.same.length, records.length);
});

test("what the account already holds is kept unless --overwrite says otherwise, and nothing is deleted", async () => {
  const { uid, email } = await account();
  const { records } = await readBackup(example);
  const mine = records.find((record) => record.section === "notes") ?? records[0];
  const docId = `${mine.section}__${encodeURIComponent(mine.key)}`;

  await db.collection("users").doc(uid).collection("records").doc(docId).set({ section: mine.section, key: mine.key, version: 4, deleted: false, valueJson: JSON.stringify(mine.section === "notes" ? "o que eu escrevi" : { ...mine.value, watchedPercent: 1 }), deviceId: "d1", openConflictId: null, updatedAt: new Date().toISOString() });
  await db.collection("users").doc(uid).collection("records").doc("notes__so-meu").set({ section: "notes", key: "so-meu", version: 1, deleted: false, valueJson: JSON.stringify("só meu"), deviceId: "d1", openConflictId: null, updatedAt: new Date().toISOString() });

  const kept = await importBackup({ auth, db, email, records, apply: true });

  assert.equal(kept.differ.length, 1);
  assert.equal(kept.differ[0].key, mine.key);
  assert.equal((await live(uid)).get(docId).version, 4, "the account's own version stays");
  assert.ok((await live(uid)).has("notes__so-meu"), "nothing is deleted");

  const replaced = await importBackup({ auth, db, email, records, apply: true, overwrite: true });

  assert.equal(replaced.overwrite.length, 1);
  assert.equal((await live(uid)).get(docId).version, 5);
});

test("it only writes into the account it was told, and refuses an unknown one or one without a profile", async () => {
  const { records } = await readBackup(example);
  const other = await account();
  const bare = await auth.createUser({ email: `semperfil${Date.now().toString(36)}@example.test`, password: "senha-forte-1" });

  await assert.rejects(() => importBackup({ auth, db, email: "ninguem@example.test", records, apply: true }));
  await assert.rejects(() => importBackup({ auth, db, email: bare.email, records, apply: true }), /ainda não tem perfil/);
  assert.equal((await live(other.uid)).size, 0, "nobody else received anything");
});
