import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// localOwnership.ts has no value imports, so the project's own TypeScript turns it into JavaScript here.
const source = readFileSync(new URL("../src/platform/ownership/localOwnership.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const own = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

// A localStorage in memory.
class MemoryStorage {
  map = new Map();
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  snapshot() { return Object.fromEntries([...this.map.entries()].sort()); }
}

const ADMIN = { id: "admin-1", role: "ADMIN", createdBy: null };
const ANA = { id: "ana-2", role: "STUDENT", createdBy: null };
const learner = (storage, tag) => {
  storage.setItem("devlife.progress.v2", `{"tag":"${tag}"}`);
  storage.setItem("devlife.sync.v1", '{"version":1,"localSignature":"a","remoteSignature":"b","lastSyncedAt":"2026-11-10T00:00:00.000Z"}');
  storage.setItem("notes:java-vars", `nota ${tag}`);
};
const shared = (storage) => {
  storage.setItem("devlife.auth.token.v1", "tok");
  storage.setItem("devlife.devices.v1", "{}");
};

test("fresh browser: nothing to bind, owner stamped", () => {
  const s = new MemoryStorage();
  assert.equal(own.readStorageState(s).generation, "fresh");
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "fresh");
  assert.equal(s.getItem("devlife.owner.v1"), "ana-2");
});

test("Sprint 21 / 21.5 browser (data, no owner, no marker): the bootstrap administrator keeps it in place", () => {
  const s = new MemoryStorage(); learner(s, "admin"); shared(s);
  assert.equal(own.readStorageState(s).generation, "legacy");
  const before = s.snapshot();
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "claimed");
  assert.equal(s.getItem("devlife.progress.v2"), before["devlife.progress.v2"]);
  assert.equal(s.getItem("notes:java-vars"), "nota admin");
  assert.equal(s.getItem("devlife.owner.v1"), "admin-1");
});

test("Sprint 21 browser, a student signs in first: she starts clean, the data waits for the administrator", () => {
  const s = new MemoryStorage(); learner(s, "admin"); shared(s);
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "switched");
  assert.equal(s.getItem("devlife.progress.v2"), null);
  assert.equal(s.getItem("notes:java-vars"), null);
  assert.ok(s.getItem("devlife.stash.legacy.devlife.progress.v2"));
  // ...and the administrator gets it back.
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
  assert.equal(s.getItem("devlife.progress.v2"), '{"tag":"admin"}');
  assert.equal(s.getItem("notes:java-vars"), "nota admin");
});

test("two people on one browser never see each other's data, and nothing is lost on the way back", () => {
  const s = new MemoryStorage(); shared(s);
  own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  own.bindLocalDataToUser(ANA, s); assert.equal(s.getItem("devlife.progress.v2"), null); learner(s, "ana");
  own.bindLocalDataToUser(ADMIN, s);
  assert.equal(s.getItem("devlife.progress.v2"), '{"tag":"admin"}');
  assert.equal(s.getItem("notes:java-vars"), "nota admin");
  own.bindLocalDataToUser(ANA, s);
  assert.equal(s.getItem("devlife.progress.v2"), '{"tag":"ana"}');
});

test("the credential and the device registry stay put whoever signs in", () => {
  const s = new MemoryStorage(); shared(s); learner(s, "admin");
  own.bindLocalDataToUser(ANA, s);
  assert.equal(s.getItem("devlife.auth.token.v1"), "tok");
  assert.equal(s.getItem("devlife.devices.v1"), "{}");
});

test("the same owner again changes nothing", () => {
  const s = new MemoryStorage(); own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  const before = s.snapshot();
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "same");
  assert.deepEqual(s.snapshot(), before);
});

test("migrating: a legacy browser is marked, its data untouched; running it again does nothing", () => {
  const s = new MemoryStorage(); learner(s, "admin");
  const data = { p: s.getItem("devlife.progress.v2"), n: s.getItem("notes:java-vars"), m: s.getItem("devlife.sync.v1") };
  const first = own.migrateStorage(s);
  assert.equal(first.before.generation, "legacy");
  assert.equal(first.after.version, own.STORAGE_VERSION);
  assert.equal(first.after.migratedFrom, 1);
  assert.deepEqual({ p: s.getItem("devlife.progress.v2"), n: s.getItem("notes:java-vars"), m: s.getItem("devlife.sync.v1") }, data);
  const again = own.migrateStorage(s);
  assert.deepEqual(again.actions, []);
});

test("migrating: a Sprint 22 browser (owner, no marker) is current and just gets the marker", () => {
  const s = new MemoryStorage(); own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  assert.equal(own.readStorageState(s).generation, "current");
  assert.equal(own.migrateStorage(s).after.version, own.STORAGE_VERSION);
});

test("migrating: an unreadable sync record is dropped (it is rebuilt), the data is kept", () => {
  const s = new MemoryStorage(); learner(s, "admin"); s.setItem("devlife.sync.v1", "{not json");
  const result = own.migrateStorage(s);
  assert.equal(s.getItem("devlife.sync.v1"), null);
  assert.equal(s.getItem("devlife.progress.v2"), '{"tag":"admin"}');
  assert.ok(result.actions.some((a) => a.includes("devlife.sync.v1")));
});

test("migrating: a sync record of an unknown version is dropped; a valid one is kept", () => {
  const s = new MemoryStorage(); s.setItem("devlife.sync.v1", '{"version":99}');
  own.migrateStorage(s); assert.equal(s.getItem("devlife.sync.v1"), null);
  const t = new MemoryStorage(); learner(t, "x"); const meta = t.getItem("devlife.sync.v1");
  own.migrateStorage(t); assert.equal(t.getItem("devlife.sync.v1"), meta);
});

test("the ownership description for the diagnostics", () => {
  const s = new MemoryStorage();
  assert.match(own.describeOwnership(s), /^unbound: no learning data yet/);
  learner(s, "x");
  assert.match(own.describeOwnership(s), /legacy data without owner/);
  own.bindLocalDataToUser(ADMIN, s);
  assert.equal(own.describeOwnership(s, "admin-1"), "bound to admin-1");
  assert.match(own.describeOwnership(s, "ana-2"), /^NOT bound/);
});

test("the storage marker is bookkeeping, not learner data: a fresh browser stays fresh and the marker never moves", () => {
  const s = new MemoryStorage();
  own.migrateStorage(s);
  assert.equal(own.readStorageState(s).generation, "current");
  assert.match(own.describeOwnership(s), /^unbound: no learning data yet/);
  own.bindLocalDataToUser(ANA, s);
  own.bindLocalDataToUser(ADMIN, s);
  assert.ok(s.getItem("devlife.storage.v1"));
  assert.equal([...s.map.keys()].filter((k) => k.startsWith("devlife.stash.")).length, 0);
});

test("the theme preview key is the browser's, not the learner's: it does not make a fresh browser 'legacy' and is never set aside", () => {
  const s = new MemoryStorage();

  s.setItem("devlife.theme.preview", "bahia-corporate");
  assert.equal(own.readStorageState(s).generation, "fresh", "a preference is not learning data");
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "fresh");

  learner(s, "ana");
  own.bindLocalDataToUser(ANA, s);
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
  assert.equal(s.getItem("devlife.theme.preview"), "bahia-corporate", "still there for whoever signs in next");
  assert.equal([...s.map.keys()].some((key) => key.startsWith("devlife.stash.") && key.includes("devlife.theme.")), false, "and never stashed");
});

test("the sidebar preference is the browser's, not the learner's: it stays put and is never set aside", () => {
  const s = new MemoryStorage();

  s.setItem("devlife.sidebar.collapsed.v1", "true");
  assert.equal(own.readStorageState(s).generation, "fresh", "a preference is not learning data");
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "fresh");

  learner(s, "ana");
  own.bindLocalDataToUser(ANA, s);
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
  assert.equal(s.getItem("devlife.sidebar.collapsed.v1"), "true");
  assert.equal([...s.map.keys()].some((key) => key.startsWith("devlife.stash.") && key.includes("devlife.sidebar.")), false);
});

test("the learning event queue is the learner's: it goes aside with its owner and never waits for somebody else's session", () => {
  const s = new MemoryStorage();

  s.setItem("devlife.owner.v1", "ana-2");
  s.setItem("devlife.storage.v1", '{"version":2}');
  s.setItem("devlife.events.v1", '{"version":1,"events":[{"id":"ana-event-1"}]}');
  s.setItem("devlife.progress.v2", '{"tag":"ana"}');
  assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
  assert.equal(s.getItem("devlife.events.v1"), null, "the administrator's session finds no events of Ana to send");
  assert.ok(s.getItem("devlife.stash.ana-2.devlife.events.v1"), "they wait with Ana");
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "switched");
  assert.equal(s.getItem("devlife.events.v1"), '{"version":1,"events":[{"id":"ana-event-1"}]}', "and come back to her, to be sent as hers");
});

test("sign-out sets the signed-in person's learning data aside: nothing of it is left in the active keys", () => {
  const s = new MemoryStorage(); shared(s);
  const session = new MemoryStorage();

  own.bindLocalDataToUser(ANA, s);
  learner(s, "ana");
  s.setItem("devlife.notes.diary", "diário da ana");
  session.setItem("devlife.guided-session.v1", "{}");
  session.setItem("devlife.journey.expanded", "[]");
  session.setItem("devlife.flash.v1", "[\"x\"]");
  session.setItem("devlife.auth.token.v1", "tok");

  own.setAsideLocalData(s, session);

  const active = [...s.map.keys()].filter((key) => key.startsWith("notes:") || (key.startsWith("devlife.") && !key.startsWith("devlife.stash.") && !key.startsWith("devlife.devices.") && !key.startsWith("devlife.auth.") && !key.startsWith("devlife.owner.") && !key.startsWith("devlife.storage.")));

  assert.deepEqual(active, [], "no progress, notes or diary remain in the active keys");
  assert.equal(s.getItem("devlife.stash.ana-2.devlife.progress.v2"), '{"tag":"ana"}', "moved aside, not deleted");
  assert.equal(s.getItem("devlife.stash.ana-2.notes:java-vars"), "nota ana");
  assert.equal(s.getItem("devlife.auth.token.v1"), "tok", "the shared credential and the device registry stay");
  assert.equal(session.getItem("devlife.guided-session.v1"), null, "the tab's own session data is dropped");
  assert.equal(session.getItem("devlife.journey.expanded"), null);
  assert.equal(session.getItem("devlife.flash.v1"), "[\"x\"]", "messages waiting for the login page stay");
  assert.equal(session.getItem("devlife.auth.token.v1"), "tok");
});

test("after a sign-out the next person starts clean and the first person gets their data back", () => {
  const s = new MemoryStorage(); shared(s);

  own.bindLocalDataToUser(ANA, s);
  learner(s, "ana");
  own.setAsideLocalData(s, null);

  const BRUNO = { id: "bruno-3", role: "STUDENT", createdBy: null };
  const outcome = own.bindLocalDataToUser(BRUNO, s);

  assert.equal(outcome.result, "fresh");
  assert.equal(s.getItem("devlife.progress.v2"), null, "Bruno does not see Ana's progress");
  assert.equal(s.getItem("notes:java-vars"), null, "nor her notes");
  assert.equal(s.getItem("devlife.owner.v1"), "bruno-3");

  s.setItem("devlife.progress.v2", '{"tag":"bruno"}');
  own.setAsideLocalData(s, null);
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "switched");
  assert.equal(s.getItem("devlife.progress.v2"), '{"tag":"ana"}', "Ana finds her own progress where she left it");
  assert.equal(s.getItem("notes:java-vars"), "nota ana");
  assert.equal(s.getItem("devlife.stash.bruno-3.devlife.progress.v2"), '{"tag":"bruno"}');
});

test("the same person signing out and in again gets their data back, administrator and local learner included", () => {
  for (const person of [ADMIN, ANA, { id: "local", role: "STUDENT", createdBy: null }]) {
    const s = new MemoryStorage();

    own.bindLocalDataToUser(person, s);
    learner(s, person.id);
    own.setAsideLocalData(s, null);
    assert.equal(s.getItem("devlife.progress.v2"), null, `${person.id} is out of the active keys`);

    own.bindLocalDataToUser(person, s);
    assert.equal(s.getItem("devlife.progress.v2"), `{"tag":"${person.id}"}`, `${person.id} gets it back`);
    assert.equal(s.getItem("notes:java-vars"), `nota ${person.id}`);
  }
});

test("setting aside twice, or with nothing to set aside, is harmless", () => {
  const s = new MemoryStorage();

  own.setAsideLocalData(s, null);
  own.setAsideLocalData(s, null);
  assert.equal(own.bindLocalDataToUser(ANA, s).result, "fresh");
  assert.match(own.describeOwnership(new MemoryStorage(), null), /unbound/);
});
