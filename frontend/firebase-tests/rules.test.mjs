import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, writeBatch } from "firebase/firestore";

// The Firestore rules, run against the real emulator (npm run test:rules). Who may read and write what, and above all
// who may NOT: a stranger, another account, a student asking for a role, a disabled account.

const env = await initializeTestEnvironment({
  projectId: "demo-devlife",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
});
test.after(() => env.cleanup());
test.beforeEach(() => env.clearFirestore());

const NOW = "2026-12-10T12:00:00.000Z";
const profile = (role, status = "ACTIVE", extra = {}) => ({
  firstName: "Teste", lastName: "", username: "", phone: "", email: "t@example.test", role, status, createdBy: null, createdAt: NOW, updatedAt: NOW, lastLoginAt: null, ...extra,
});

async function seed() {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, "users/alice"), profile("STUDENT"));
    await setDoc(doc(db, "users/bob"), profile("STUDENT"));
    await setDoc(doc(db, "users/carol"), profile("MANAGER"));
    await setDoc(doc(db, "users/dave"), profile("ADMIN"));
    await setDoc(doc(db, "users/erin"), profile("STUDENT", "DISABLED"));
    await setDoc(doc(db, "users/alice/records/notes__reflection"), { section: "notes", key: "reflection", version: 1, deleted: false, valueJson: '"minha nota"', deviceId: "d1", openConflictId: null, updatedAt: NOW });
    await setDoc(doc(db, "users/alice/records/progress__lesson"), record("progress", "lesson"));
    await setDoc(doc(db, "users/alice/sync/cursor"), { headSeq: 1, minSeq: 0, epoch: 1, nextConflictId: 1, openConflicts: 0 });
    await setDoc(doc(db, "users/erin/records/notes__x"), { section: "notes", key: "x", version: 1, deleted: false, valueJson: '"x"', deviceId: "d1", openConflictId: null, updatedAt: NOW });
  });
}

const as = (uid) => env.authenticatedContext(uid).firestore();
const anonymous = () => env.unauthenticatedContext().firestore();
const record = (section, key, extra = {}) => ({ section, key, version: 1, deleted: false, valueJson: "{}", deviceId: "d1", openConflictId: null, updatedAt: NOW, ...extra });

test("somebody who is not signed in reads and writes nothing", async () => {
  await seed();
  const db = anonymous();

  await assertFails(getDoc(doc(db, "users/alice")));
  await assertFails(getDoc(doc(db, "users/alice/records/notes__reflection")));
  await assertFails(setDoc(doc(db, "users/alice/records/notes__x"), record("notes", "x")));
  await assertFails(setDoc(doc(db, "users/zed"), profile("STUDENT")));
  await assertFails(getDocs(collection(db, "users")));
});

test("anything not named in the rules is closed, even to an administrator", async () => {
  await seed();

  await assertFails(setDoc(doc(as("dave"), "segredos/um"), { a: 1 }));
  await assertFails(getDoc(doc(as("dave"), "segredos/um")));
  await assertFails(getDoc(doc(as("alice"), "usernames/alice")));
});

test("a person creates their own profile, and only as an active student", async () => {
  const db = as("zed");

  await assertSucceeds(setDoc(doc(db, "users/zed"), profile("STUDENT")));
  await assertFails(setDoc(doc(as("yan"), "users/yan"), profile("ADMIN")), "an administrator by choosing the role");
  await assertFails(setDoc(doc(as("xia"), "users/xia"), profile("MANAGER")));
  await assertFails(setDoc(doc(as("wes"), "users/wes"), profile("STUDENT", "DISABLED")));
  await assertFails(setDoc(doc(as("vic"), "users/vic"), profile("STUDENT", "ACTIVE", { createdBy: "dave" })));
  await assertFails(setDoc(doc(as("uma"), "users/uma"), { ...profile("STUDENT"), extra: "campo novo" }));
  await assertFails(setDoc(doc(as("tom"), "users/alice"), profile("STUDENT")), "a profile for somebody else's uid");
});

test("the first visitor does not become an administrator", async () => {
  // No administrator exists yet: nothing in the rules lets a signed-in stranger create one.
  const db = as("first");

  await assertFails(setDoc(doc(db, "users/first"), profile("ADMIN")));
  await assertSucceeds(setDoc(doc(db, "users/first"), profile("STUDENT")));
  await assertFails(updateDoc(doc(db, "users/first"), { role: "ADMIN" }));
});

test("a student cannot give themselves a role, activate themselves or change who created the account", async () => {
  await seed();
  const db = as("alice");

  await assertFails(updateDoc(doc(db, "users/alice"), { role: "ADMIN" }));
  await assertFails(updateDoc(doc(db, "users/alice"), { role: "MANAGER" }));
  await assertFails(updateDoc(doc(db, "users/alice"), { status: "DISABLED" }));
  await assertFails(updateDoc(doc(db, "users/alice"), { createdBy: "dave" }));
  await assertFails(updateDoc(doc(db, "users/alice"), { email: "outro@example.test" }));
  await assertSucceeds(updateDoc(doc(db, "users/alice"), { firstName: "Alice", phone: "11 99999-0000", updatedAt: NOW }));
  await assertSucceeds(updateDoc(doc(db, "users/alice"), { lastLoginAt: NOW }));
});

test("a student does not read other profiles, lists the users or touches another account", async () => {
  await seed();
  const db = as("alice");

  await assertSucceeds(getDoc(doc(db, "users/alice")));
  await assertFails(getDoc(doc(db, "users/bob")));
  await assertFails(getDocs(collection(db, "users")));
  await assertFails(updateDoc(doc(db, "users/bob"), { role: "ADMIN" }));
  await assertFails(deleteDoc(doc(db, "users/alice")));
});

test("account A cannot read or write account B's learning data, and the reverse", async () => {
  await seed();
  const alice = as("alice");
  const bob = as("bob");

  await assertSucceeds(getDoc(doc(alice, "users/alice/records/notes__reflection")));
  await assertSucceeds(setDoc(doc(alice, "users/alice/records/notes__outra"), record("notes", "outra")));
  await assertFails(getDoc(doc(bob, "users/alice/records/notes__reflection")));
  await assertFails(setDoc(doc(bob, "users/alice/records/notes__reflection"), record("notes", "reflection", { version: 99 })));
  await assertFails(getDocs(collection(bob, "users/alice/records")));
  await assertFails(getDoc(doc(bob, "users/alice/sync/cursor")));
  await assertFails(setDoc(doc(bob, "users/alice/changes/000000000009"), { seq: 9, section: "notes", key: "x", kind: "UPSERT", version: 1, valueJson: null }));
  await assertFails(setDoc(doc(bob, "users/alice/events/e1"), { eventType: "NOTE_TAKEN", focusSeconds: 0 }));

  await assertSucceeds(setDoc(doc(bob, "users/bob/records/notes__reflection"), record("notes", "reflection")));
  await assertFails(getDoc(doc(alice, "users/bob/records/notes__reflection")));
});

test("the learning data must have the shape the app writes, and records are never deleted", async () => {
  await seed();
  const db = as("alice");

  await assertFails(setDoc(doc(db, "users/alice/records/notes__bad"), { ...record("notes", "bad"), version: "1" }));
  await assertFails(setDoc(doc(db, "users/alice/records/notes__bad"), { ...record("notes", "bad"), extra: true }));
  await assertFails(setDoc(doc(db, "users/alice/records/outra__bad"), record("outra", "bad")));
  await assertFails(setDoc(doc(db, "users/alice/records/notes__big"), record("notes", "big", { valueJson: "x".repeat(600001) })));
  await assertFails(deleteDoc(doc(db, "users/alice/records/notes__reflection")));
  await assertSucceeds(setDoc(doc(db, "users/alice/records/notes__reflection"), record("notes", "reflection", { version: 2, deleted: true, valueJson: null })));

  await assertSucceeds(setDoc(doc(db, "users/alice/changes/000000000002"), { seq: 2, section: "notes", key: "x", kind: "UPSERT", version: 1, valueJson: null }));
  await assertFails(setDoc(doc(db, "users/alice/changes/000000000002"), { seq: 2, section: "notes", key: "x", kind: "UPSERT", version: 7, valueJson: null }), "the feed is append-only");
  await assertFails(setDoc(doc(db, "users/alice/changes/abc"), { seq: 3, section: "notes", key: "x", kind: "UPSERT", version: 1, valueJson: null }));
  await assertSucceeds(setDoc(doc(db, "users/alice/sync/cursor"), { headSeq: 2, minSeq: 0, epoch: 1, nextConflictId: 1, openConflicts: 0 }));
  await assertFails(setDoc(doc(db, "users/alice/sync/outro"), { headSeq: 2, minSeq: 0, epoch: 1 }));
  await assertSucceeds(setDoc(doc(db, "users/alice/events/e1"), { eventType: "NOTE_TAKEN", focusSeconds: 0, payload: {} }));
  await assertFails(setDoc(doc(db, "users/alice/events/e2"), { eventType: "OUTRO", focusSeconds: 0 }));
});

test("a manager reads students' progress but writes nothing of theirs and does not manage accounts", async () => {
  await seed();
  const carol = as("carol");

  await assertFails(getDoc(doc(carol, "users/alice/records/notes__reflection")));
  await assertFails(getDoc(doc(as("dave"), "users/alice/records/notes__reflection")));
  await assertSucceeds(getDoc(doc(carol, "users/alice/records/progress__lesson")));
  await assertSucceeds(getDoc(doc(carol, "users/alice/records/progress__%40last")));
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/alice/records/progress__%40last"), record("notes", "private"));
  });
  await assertFails(getDoc(doc(carol, "users/alice/records/progress__%40last")));
  await assertSucceeds(getDocs(query(collection(carol, "users/alice/records"), where("section", "==", "progress"))));
  await assertFails(getDocs(collection(carol, "users/alice/records")));
  await assertSucceeds(getDocs(collection(carol, "users")));
  await assertSucceeds(getDoc(doc(carol, "users/bob")));
  await assertFails(setDoc(doc(carol, "users/alice/records/notes__reflection"), record("notes", "reflection", { version: 5 })));
  await assertFails(updateDoc(doc(carol, "users/alice"), { role: "ADMIN" }));
  await assertFails(updateDoc(doc(carol, "users/bob"), { status: "DISABLED" }));
  await assertFails(getDoc(doc(carol, "users/alice/sync/cursor")), "the sync machinery is the owner's");
});

test("an administrator changes other accounts' role and status, never their own, and never deletes", async () => {
  await seed();
  const dave = as("dave");

  await assertSucceeds(updateDoc(doc(dave, "users/bob"), { role: "MANAGER", updatedAt: NOW }));
  await assertSucceeds(updateDoc(doc(dave, "users/bob"), { status: "DISABLED", updatedAt: NOW }));
  await assertSucceeds(updateDoc(doc(dave, "users/bob"), { status: "ACTIVE", role: "ADMIN", updatedAt: NOW }));
  await assertFails(updateDoc(doc(dave, "users/bob"), { role: "SUPERUSER" }));
  await assertFails(updateDoc(doc(dave, "users/bob"), { email: "x@example.test" }), "the e-mail is Firebase Authentication's");
  await assertFails(updateDoc(doc(dave, "users/dave"), { role: "STUDENT" }), "an administrator does not demote themselves");
  await assertFails(updateDoc(doc(dave, "users/dave"), { status: "DISABLED" }));
  await assertFails(deleteDoc(doc(dave, "users/bob")));
  await assertSucceeds(getDocs(collection(dave, "users")));
  await assertFails(setDoc(doc(dave, "users/alice/records/notes__x"), record("notes", "x")), "an administrator does not write the learner's data");
});

test("a disabled account reads its own profile and nothing else", async () => {
  await seed();
  const erin = as("erin");

  await assertSucceeds(getDoc(doc(erin, "users/erin")));
  await assertFails(getDoc(doc(erin, "users/erin/records/notes__x")));
  await assertFails(setDoc(doc(erin, "users/erin/records/notes__y"), record("notes", "y")));
  await assertFails(updateDoc(doc(erin, "users/erin"), { status: "ACTIVE" }));
  await assertFails(updateDoc(doc(erin, "users/erin"), { firstName: "Erin" }));

  // And a disabled administrator is no administrator.
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/dave"), profile("ADMIN", "DISABLED"));
  });
  await assertFails(updateDoc(doc(as("dave"), "users/bob"), { role: "ADMIN", updatedAt: NOW }));
});

test("an account whose profile does not exist yet reads only that profile", async () => {
  const db = as("nova");

  await assertSucceeds(getDoc(doc(db, "users/nova")));
  await assertFails(setDoc(doc(db, "users/nova/records/notes__x"), record("notes", "x")));
});

test("a username claim cannot be created separately or in somebody else's name", async () => {
  const claim = { uid: "alice", claimedAt: NOW };

  await assertFails(setDoc(doc(as("alice"), "usernames/alice.dev"), claim), "no matching profile in the batch");
  await assertFails(setDoc(doc(as("bob"), "usernames/bob.dev"), claim), "a claim in somebody else's name");
  await assertFails(setDoc(doc(as("bob"), "usernames/Bad Name"), { uid: "bob", claimedAt: NOW }));
  await assertFails(getDoc(doc(as("alice"), "usernames/alice.dev")));
  await assertFails(deleteDoc(doc(as("alice"), "usernames/alice.dev")));
  await assertFails(setDoc(doc(anonymous(), "usernames/anon.dev"), { uid: "anon", claimedAt: NOW }));
});

test("sign-up writes the username claim and the profile together, and a taken username fails both", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "usernames/taken"), { uid: "someone", claimedAt: NOW });
  });

  const zoe = as("zoe");
  const fresh = writeBatch(zoe);
  fresh.set(doc(zoe, "usernames/zoe"), { uid: "zoe", claimedAt: NOW });
  fresh.set(doc(zoe, "users/zoe"), profile("STUDENT", "ACTIVE", { username: "zoe" }));
  await assertSucceeds(fresh.commit());
  await assertFails(setDoc(doc(zoe, "usernames/another"), { uid: "zoe", claimedAt: NOW }));
  await assertFails(setDoc(doc(as("other"), "users/other"), profile("STUDENT", "ACTIVE", { username: "zoe" })));
  const newcomer = as("newcomer");
  const extra = writeBatch(newcomer);
  extra.set(doc(newcomer, "users/newcomer"), profile("STUDENT", "ACTIVE", { username: "newcomer" }));
  extra.set(doc(newcomer, "usernames/newcomer"), { uid: "newcomer", claimedAt: NOW });
  extra.set(doc(newcomer, "usernames/unrelated"), { uid: "newcomer", claimedAt: NOW });
  await assertFails(extra.commit());

  const db = as("max");
  const clash = writeBatch(db);
  clash.set(doc(db, "usernames/taken"), { uid: "max", claimedAt: NOW });
  clash.set(doc(db, "users/max"), profile("STUDENT", "ACTIVE", { username: "taken" }));
  await assertFails(clash.commit());
  await env.withSecurityRulesDisabled(async (context) => {
    assert.equal((await getDoc(doc(context.firestore(), "users/max"))).exists(), false, "no half account");
  });
});

// Manager feedback ------------------------------------------------------------------------------------------------

const feedback = (extra = {}) => ({
  studentId: "alice", managerId: "carol", managerName: "Carol", goal: "Fechar o módulo de Java", notes: "", studentReply: "", studentAckAt: null,
  sprintTag: "S1", feedbackType: "SPRINT", status: "ACTIVE", alignmentStatus: "NOVO", createdAt: NOW, updatedAt: NOW, ...extra,
});

async function seedFeedback() {
  await seed();
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "feedback/f1"), feedback());
  });
}

test("a leader writes feedback in their own name; students and strangers do not", async () => {
  await seed();

  await assertSucceeds(setDoc(doc(as("carol"), "feedback/novo"), feedback()));
  await assertSucceeds(setDoc(doc(as("dave"), "feedback/novo2"), feedback({ managerId: "dave" })));
  await assertFails(setDoc(doc(as("carol"), "feedback/falso"), feedback({ managerId: "dave" })), "in somebody else's name");
  await assertFails(setDoc(doc(as("alice"), "feedback/proprio"), feedback({ managerId: "alice" })), "a student writes no direction");
  await assertFails(setDoc(doc(anonymous(), "feedback/anon"), feedback()));
});

test("feedback is read by the collaborator it is for and by leaders, nobody else", async () => {
  await seedFeedback();

  await assertSucceeds(getDoc(doc(as("alice"), "feedback/f1")));
  await assertSucceeds(getDoc(doc(as("carol"), "feedback/f1")));
  await assertFails(getDoc(doc(as("bob"), "feedback/f1")));
  await assertFails(getDoc(doc(anonymous(), "feedback/f1")));
  await assertFails(getDoc(doc(as("erin"), "feedback/f1")));
});

test("the collaborator acknowledges and answers, and nothing else of the feedback", async () => {
  await seedFeedback();
  const alice = as("alice");

  await assertSucceeds(updateDoc(doc(alice, "feedback/f1"), { status: "ACKNOWLEDGED", alignmentStatus: "CIENTE", studentAckAt: NOW, updatedAt: NOW }));
  await assertSucceeds(updateDoc(doc(alice, "feedback/f1"), { studentReply: "Tenho uma dúvida", alignmentStatus: "EM_DISCUSSAO", updatedAt: NOW }));
  await assertFails(updateDoc(doc(alice, "feedback/f1"), { goal: "Outra meta" }));
  await assertFails(updateDoc(doc(alice, "feedback/f1"), { status: "ARCHIVED" }));
  await assertFails(updateDoc(doc(alice, "feedback/f1"), { managerId: "alice" }));
  await assertFails(updateDoc(doc(as("bob"), "feedback/f1"), { studentReply: "intruso" }));
  await assertFails(deleteDoc(doc(alice, "feedback/f1")));
});

test("a leader edits and archives the direction but does not answer for the collaborator", async () => {
  await seedFeedback();
  const carol = as("carol");

  await assertSucceeds(updateDoc(doc(carol, "feedback/f1"), { goal: "Meta ajustada", updatedAt: NOW }));
  await assertSucceeds(updateDoc(doc(carol, "feedback/f1"), { status: "ARCHIVED", updatedAt: NOW }));
  await assertFails(updateDoc(doc(carol, "feedback/f1"), { studentReply: "resposta em nome do aluno" }));
  await assertFails(updateDoc(doc(carol, "feedback/f1"), { studentId: "bob" }));
  await assertFails(deleteDoc(doc(carol, "feedback/f1")));
});
