import assert from "node:assert/strict";
import test from "node:test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createServer } from "vite";
import { grantRole } from "../scripts/firebase/grantRole.mjs";

// The leadership's screens on Firestore, through the same api() the Java bridge answers: an administrator made out of
// band, changing roles; a manager following collaborators; feedback between a manager and a collaborator.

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
const users = await vite.ssrLoadModule("/src/platform/auth/userService.ts");
const manager = await vite.ssrLoadModule("/src/services/managerService.ts");
const sync = await vite.ssrLoadModule("/src/persistence/firestore/firestoreSyncClient.ts");

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

async function person(label) {
  const name = `${label}${unique()}`;
  const email = `${name}@example.test`;

  await accounts.registerWithFirebase({ firstName: label, lastName: "Teste", username: name, phone: "11 99999-0000", email, password: "senha-forte-1" });

  return { email, uid: firebase.getFirebase().auth.currentUser.uid, name };
}

const signInAs = (email) => accounts.signInWithFirebase(email, "senha-forte-1", false);

test("the first administrator is made out of band, and nobody else can make one", async () => {
  const dave = await person("Dave");

  // In the browser nothing lets an account promote itself (the rules also refuse it: see rules.test.mjs).
  await assert.rejects(() => apiModule.api(`users/${dave.uid}`, { method: "PUT", body: { role: "ADMIN" } }), (error) => error.code === "FORBIDDEN");
  assert.equal((await accounts.restoreFirebaseSession()).session.user.role, "STUDENT");

  const plan = await grantRole({ auth: adminAuth, db: adminDb, email: dave.email, role: "ADMIN", apply: false });
  assert.deepEqual(plan.after, { role: "ADMIN", status: "ACTIVE" });
  assert.equal((await adminDb.collection("users").doc(dave.uid).get()).data().role, "STUDENT", "a dry run changes nothing");

  const done = await grantRole({ auth: adminAuth, db: adminDb, email: dave.email, role: "ADMIN" });
  assert.equal(done.applied, true);
  assert.equal((await accounts.restoreFirebaseSession()).session.user.role, "ADMIN");

  await assert.rejects(() => grantRole({ auth: adminAuth, db: adminDb, email: dave.email, role: "SUPER" }), /Papel inválido/);
  await assert.rejects(() => grantRole({ auth: adminAuth, db: adminDb, email: "ninguem@example.test", role: "ADMIN" }));
  await assert.rejects(() => grantRole({ auth: adminAuth, db: adminDb, email: dave.email }), /--role/);
});

test("an administrator lists accounts, changes roles and status; a student cannot, and some things are said not to exist", async () => {
  const admin1 = await person("Adm");
  const student = await person("Aluno");
  const bystander = await person("Outro");

  await grantRole({ auth: adminAuth, db: adminDb, email: admin1.email, role: "ADMIN" });
  await signInAs(admin1.email);

  const all = await users.listUsers();
  assert.ok(all.length >= 3);
  assert.deepEqual((await users.listUsers({ search: student.name })).map((user) => user.id), [student.uid]);
  assert.ok((await users.listUsers({ role: "ADMIN" })).every((user) => user.role === "ADMIN"));

  const promoted = await users.updateUser(student.uid, { role: "MANAGER", firstName: "Aluna" });
  assert.equal(promoted.role, "MANAGER");
  assert.equal(promoted.firstName, "Aluna");

  assert.equal((await users.deactivateUser(bystander.uid)).status, "DISABLED");
  assert.equal((await users.reactivateUser(bystander.uid)).status, "ACTIVE");

  await assert.rejects(() => users.updateUser(student.uid, { password: "nova-senha-1", confirmPassword: "nova-senha-1" }), (error) => error.code === "NOT_SUPPORTED");
  await assert.rejects(() => users.updateUser(student.uid, { email: "outro@example.test" }), (error) => error.code === "NOT_SUPPORTED");
  assert.equal(users.createUser, undefined, "the service has no way to create somebody else's account");
  assert.equal(users.deleteUser, undefined, "the service has no way to delete an account");
  await assert.rejects(() => apiModule.api("users", { method: "POST", body: { email: "x@y.test" } }), (error) => error.code === "NOT_SUPPORTED");
  await assert.rejects(() => apiModule.api(`users/${student.uid}`, { method: "DELETE" }), (error) => error.code === "NOT_SUPPORTED");
  await assert.rejects(() => apiModule.api(`users/${student.uid}/delete`, { method: "POST" }), (error) => error.code === "NOT_SUPPORTED");
  assert.equal((await apiModule.api("platform/summary")).users.total >= 1, true, "the platform statistics are counted from Firestore now");
  await assert.rejects(() => apiModule.api("platform/devices"), (error) => error.code === "NOT_FOUND");
  const matrix = await apiModule.api("platform/roles");
  assert.ok(matrix.roles.MANAGER.includes("leadership:view") && !matrix.roles.STUDENT.includes("leadership:view"));

  // Nobody deactivates their own account; the answer says why.
  await assert.rejects(() => users.deactivateUser(admin1.uid), (error) => error.code === "FORBIDDEN" && /própria conta/.test(error.message));
  assert.equal((await adminDb.collection("users").doc(admin1.uid).get()).data().status, "ACTIVE");

  // The disabled account is turned away at sign-in, with the clear message, and stays out of the data.
  await users.deactivateUser(bystander.uid);
  await accounts.signOutOfFirebase();
  await assert.rejects(
    () => signInAs(bystander.email),
    (error) => error.code === "ACCOUNT_DISABLED" && error.message === "Esta conta foi desativada. Entre em contato com a administração.",
  );
  assert.equal(firebase.getFirebase().auth.currentUser, null);

  // A student asking for any of it is refused by the rules.
  await signInAs(admin1.email);
  await users.reactivateUser(bystander.uid);
  await accounts.signOutOfFirebase();
  await signInAs(bystander.email);
  await assert.rejects(() => users.listUsers(), (error) => error.code === "FORBIDDEN");
  await assert.rejects(() => users.deactivateUser(student.uid), (error) => error.code === "FORBIDDEN");
});

test("an account that is deactivated while its session is open is let out at once", async () => {
  const gina = await person("Gina");
  const out = new Promise((resolve) => {
    const stop = accounts.watchFirebaseAccount(gina.uid, "STUDENT", () => {
      stop();
      resolve("disabled");
    });
  });

  await adminDb.collection("users").doc(gina.uid).update({ status: "DISABLED" });
  assert.equal(await Promise.race([out, new Promise((resolve) => setTimeout(() => resolve("still open"), 8000))]), "disabled");
  await adminDb.collection("users").doc(gina.uid).update({ status: "ACTIVE" });
});

test("a manager follows collaborators, writes feedback, and the collaborator acknowledges and answers", async () => {
  const lead = await person("Lider");
  const alice = await person("Alice");

  await grantRole({ auth: adminAuth, db: adminDb, email: lead.email, role: "MANAGER" });

  // The collaborator has some progress for the manager to see.
  await signInAs(alice.email);
  await sync.firestoreSyncClient.push({ since: 0, epoch: 1, queueDepth: 0, state: "x", ops: [
    { opId: `p-${unique()}`, section: "progress", key: "reflection", kind: "UPSERT", baseVersion: 0, value: { currentTime: 5, duration: 10, watchedPercent: 50, status: "IN_PROGRESS" } },
    { opId: `q-${unique()}`, section: "progress", key: "@last", kind: "UPSERT", baseVersion: 0, value: { conceptId: "reflection" } },
  ] });
  await accounts.signOutOfFirebase();

  await signInAs(lead.email);
  assert.ok((await users.listCollaborators()).some((user) => user.id === alice.uid));

  const progress = await users.getUserProgress(alice.uid);
  assert.equal(progress.lastConceptId, "reflection");
  assert.equal(progress.concepts.reflection.watchedPercent, 50);

  const first = await manager.saveManagerFeedback({ studentId: alice.uid, goal: "Fechar Java", notes: "Foco em collections", sprintTag: "S1" });
  assert.equal(first.status, "ACTIVE");
  assert.equal(first.alignmentStatus, "NOVO");
  assert.equal(first.managerId, lead.uid);

  const second = await manager.saveManagerFeedback({ studentId: alice.uid, goal: "Fechar Spring" });
  const history = await manager.getManagerFeedbackHistory(alice.uid);

  assert.equal((await manager.getManagerFeedback(alice.uid)).id, second.id);
  assert.deepEqual(history.map((item) => item.status), ["ACTIVE", "ARCHIVED"], "the previous direction is archived, not lost");
  await assert.rejects(() => manager.saveManagerFeedback({ studentId: alice.uid, goal: "  " }), (error) => error.field === "goal");
  await accounts.signOutOfFirebase();

  await signInAs(alice.email);
  assert.equal((await manager.getManagerFeedback(alice.uid)).goal, "Fechar Spring");
  assert.equal((await manager.replyFeedback(second.id, "Tenho uma dúvida sobre Spring")).alignmentStatus, "EM_DISCUSSAO");
  const acknowledged = await manager.ackFeedback(second.id);

  assert.equal(acknowledged.status, "ACKNOWLEDGED");
  assert.equal(acknowledged.alignmentStatus, "CIENTE");
  assert.ok(acknowledged.studentAckAt);
  assert.equal(acknowledged.studentReply, "Tenho uma dúvida sobre Spring");
  await assert.rejects(() => manager.saveManagerFeedback({ studentId: alice.uid, goal: "Auto-direção" }), (error) => error.code === "FORBIDDEN");
});

test("someone changes their own password with reauthentication: a wrong current password is refused and spaces are kept", async () => {
  const eve = await person("Eva");
  const spaced = " nova senha 2 ";

  await assert.rejects(() => users.updateOwnPassword(eve.uid, "senha-errada-9", "outra-senha-3", "outra-senha-3"), (error) => error.code === "BAD_CREDENTIALS" && error.field === "currentPassword");
  await assert.rejects(() => users.updateOwnPassword(eve.uid, "", "outra-senha-3", "outra-senha-3"), (error) => error.field === "currentPassword");
  await assert.rejects(() => users.updateOwnPassword(eve.uid, "senha-forte-1", "123", "123"), (error) => error.code === "VALIDATION" && error.field === "password");
  await assert.rejects(() => users.updateOwnPassword("outro-uid", "senha-forte-1", "outra-senha-3", "outra-senha-3"), (error) => error.code === "FORBIDDEN");

  await users.updateOwnPassword(eve.uid, "senha-forte-1", spaced, spaced);
  await accounts.signOutOfFirebase();

  await assert.rejects(() => signInAs(eve.email), (error) => error.code === "BAD_CREDENTIALS");
  await assert.rejects(() => accounts.signInWithFirebase(eve.email, spaced.trim(), false), (error) => error.code === "BAD_CREDENTIALS");
  assert.equal((await accounts.signInWithFirebase(eve.email, spaced, false)).user.id, eve.uid, "the new password is exactly what was typed");
});

const EMULATOR_AUTH = "http://127.0.0.1:9099";
const resetCodesOf = async (email) =>
  ((await (await fetch(`${EMULATOR_AUTH}/emulator/v1/projects/demo-devlife/oobCodes`)).json()).oobCodes ?? []).filter((code) => code.email === email.toLowerCase() && code.requestType === "PASSWORD_RESET");

test("password recovery: a valid e-mail sends the reset link back to the DevLife login, and the link really resets the password", async () => {
  const fran = await person("Fran");

  await accounts.signOutOfFirebase();
  await accounts.requestPasswordReset(`  ${fran.email}  `);

  const [sent] = await resetCodesOf(fran.email);

  assert.ok(sent, "the emulator recorded the reset e-mail");
  assert.equal(new URL(sent.oobLink).searchParams.get("continueUrl"), "http://127.0.0.1:5173/login?reset=1", "Continuar leads back to the DevLife login, which says the password was reset");

  const applied = await fetch(`${EMULATOR_AUTH}/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oobCode: sent.oobCode, newPassword: "senha-recuperada-7" }),
  });

  assert.equal(applied.status, 200);
  await assert.rejects(() => signInAs(fran.email), (error) => error.code === "BAD_CREDENTIALS");
  assert.equal((await accounts.signInWithFirebase(fran.email, "senha-recuperada-7", false)).user.id, fran.uid);

  const reused = await fetch(`${EMULATOR_AUTH}/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oobCode: sent.oobCode, newPassword: "outra-senha-8" }),
  });

  assert.equal(reused.status, 400, "a used link is refused");
});

test("password recovery: an unknown address gets the same neutral answer (and no e-mail), a malformed one is a validation error before anything is sent", async () => {
  const unknown = `ninguem${unique()}@example.test`;

  await accounts.requestPasswordReset(unknown);
  assert.deepEqual(await resetCodesOf(unknown), []);

  // A malformed address is stopped before asking Firebase (the form rule) and, if it got through, Firebase's own answer is a validation error.
  const rules = await vite.ssrLoadModule("/src/platform/auth/formRules.ts");

  assert.equal(rules.checkEmail("isto-nao-e-email"), "Informe um e-mail válido.");
  assert.equal(accounts.passwordResetFailure({ code: "auth/invalid-email" }).field, "email");
});

test("password recovery: what the person is told for each Firebase failure", () => {
  const failure = (code) => accounts.passwordResetFailure({ code });

  assert.equal(failure("auth/invalid-email").message, "Informe um e-mail válido.");
  assert.equal(failure("auth/too-many-requests").code, "TOO_MANY_REQUESTS");
  assert.match(failure("auth/too-many-requests").message, /Muitas tentativas/);
  assert.equal(failure("auth/network-request-failed").code, "NETWORK_ERROR");
  assert.match(failure("auth/network-request-failed").message, /Sem conexão/);
});

test("a role changed while the app is open restarts the page, which then starts with the new role", async () => {
  const hugo = await person("Hugo");
  let reloads = 0;
  const original = globalThis.window.location.reload;

  globalThis.window.location.reload = () => {
    reloads += 1;
  };

  const stop = accounts.watchFirebaseAccount(hugo.uid, "STUDENT", () => undefined);

  try {
    await adminDb.collection("users").doc(hugo.uid).update({ role: "MANAGER" });

    for (let waited = 0; reloads === 0 && waited < 8000; waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    assert.ok(reloads > 0, "the page restarts when the role changes");
    assert.equal((await accounts.restoreFirebaseSession()).session.user.role, "MANAGER");
  } finally {
    stop();
    globalThis.window.location.reload = original;
  }
});

const signUp = (fields) => accounts.registerWithFirebase({ firstName: "Nova", lastName: "Pessoa", phone: "", password: "senha-forte-1", ...fields });
const authUserOf = (email) => adminAuth.getUserByEmail(email.toLowerCase()).catch((error) => (error.code === "auth/user-not-found" ? null : Promise.reject(error)));

test("sign-up without a phone works (the phone is optional) and the profile keeps it empty", async () => {
  const name = `semfone${unique()}`;
  const email = `${name}@example.test`;
  const session = await signUp({ username: name, email });

  assert.equal(session.user.phone, "");
  assert.equal((await adminDb.collection("users").doc(session.user.id).get()).data().phone, "");

  const rules = await vite.ssrLoadModule("/src/platform/auth/formRules.ts");

  assert.equal(rules.checkOptionalPhone(""), null);
  assert.equal(rules.checkOptionalPhone("   "), null);
  assert.equal(rules.checkOptionalPhone("11 99999-0000"), null);
  assert.equal(rules.checkOptionalPhone("abc"), "Informe um telefone válido, com DDD.");
});

test("sign-up with an e-mail that already has an account says so at the e-mail field and leaves the first account alone", async () => {
  const first = await person("Dup");

  await accounts.signOutOfFirebase();
  await assert.rejects(
    () => signUp({ username: `outro${unique()}`, email: first.email }),
    (error) => error.code === "CONFLICT" && error.field === "email" && /^Este e-mail já está cadastrado\./.test(error.message),
  );
  assert.equal((await adminDb.collection("users").doc(first.uid).get()).exists, true);
  assert.equal((await signInAs(first.email)).user.id, first.uid, "the first account still signs in");
});

test("a failed profile write (taken username) removes the new Firebase account, so the e-mail can be used again", async () => {
  const owner = await person("Dono");
  const email = `retry${unique()}@example.test`;

  await accounts.signOutOfFirebase();
  await assert.rejects(
    () => signUp({ username: owner.name, email }),
    (error) => error.code === "CONFLICT" && error.field === "username" && /já está em uso/.test(error.message),
  );
  assert.equal(await authUserOf(email), null, "no orphan Firebase account is left behind");
  assert.equal(firebase.getFirebase().auth.currentUser, null);

  const retry = await signUp({ username: `livre${unique()}`, email });

  assert.equal(retry.user.email, email);
  assert.ok(await authUserOf(email));
});

test("fields the profile rules would refuse are rejected before any Firebase account is made", async () => {
  const email = `longo${unique()}@example.test`;

  await accounts.signOutOfFirebase();
  await assert.rejects(() => signUp({ username: `longo${unique()}`, email, phone: "1".repeat(40) }), (error) => error.code === "VALIDATION" && error.field === "phone");
  await assert.rejects(() => signUp({ username: "a b", email }), (error) => error.code === "VALIDATION" && error.field === "username");
  await assert.rejects(() => signUp({ username: `longo${unique()}`, email, firstName: "N".repeat(81) }), (error) => error.field === "firstName");
  assert.equal(await authUserOf(email), null);
});

test("signing out leaves none of the person's progress or notes in the browser's active keys, and the next person sees none of it", async () => {
  const sessionService = await vite.ssrLoadModule("/src/platform/auth/sessionService.ts");
  const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
  const ana = await person("Ana");
  const store = globalThis.window.localStorage;

  ownership.bindLocalDataToUser({ id: ana.uid, role: "STUDENT", createdBy: null }, store);
  store.setItem("devlife.progress.v2", '{"tag":"ana"}');
  store.setItem("notes:java-vars", "nota da ana");
  await signInAs(ana.email);
  await sessionService.restoreSession();
  await sessionService.signOut();

  assert.equal(store.getItem("devlife.progress.v2"), null);
  assert.equal(store.getItem("notes:java-vars"), null);
  assert.equal(firebase.getFirebase().auth.currentUser, null);

  const bruno = await person("Bruno");

  assert.equal(ownership.bindLocalDataToUser({ id: bruno.uid, role: "STUDENT", createdBy: null }, store).result, "fresh");
  assert.equal(store.getItem("devlife.progress.v2"), null, "the next person starts with nothing of the first one's");
  assert.equal(store.getItem("notes:java-vars"), null);

  ownership.setAsideLocalData(store, null);
  ownership.bindLocalDataToUser({ id: ana.uid, role: "STUDENT", createdBy: null }, store);
  assert.equal(store.getItem("notes:java-vars"), "nota da ana", "and the first person finds their own data again");
});
