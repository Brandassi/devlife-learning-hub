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

test("an interrupted switch resumes without attributing the previous owner's data to another account", () => {
  const s = new MemoryStorage();
  own.bindLocalDataToUser(ADMIN, s);
  learner(s, "admin");
  const set = s.setItem.bind(s);
  s.setItem = (key, value) => {
    if (key.startsWith("devlife.stash.")) throw new Error("quota");
    set(key, value);
  };
  const oldError = console.error;
  console.error = () => {};
  try {
    assert.equal(own.bindLocalDataToUser(ANA, s).result, "failed");
    s.setItem = set;
    assert.equal(own.bindLocalDataToUser(ANA, s).result, "same");
    assert.equal(s.getItem("notes:java-vars"), null);
    assert.equal(s.getItem("devlife.owner.v1"), "ana-2");
    assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
    assert.equal(s.getItem("notes:java-vars"), "nota admin");
  } finally {
    console.error = oldError;
  }
});

test("switches resume after every storage mutation without losing either account", () => {
  const initial = new MemoryStorage();
  own.migrateStorage(initial);
  own.bindLocalDataToUser(ADMIN, initial); learner(initial, "admin");
  own.bindLocalDataToUser(ANA, initial); learner(initial, "ana");
  own.bindLocalDataToUser(ADMIN, initial);
  const snapshot = initial.snapshot();
  const copy = () => {
    const storage = new MemoryStorage();
    storage.map = new Map(Object.entries(snapshot));
    return storage;
  };
  const baseline = copy();
  let operations = 0;
  const baselineSet = baseline.setItem.bind(baseline);
  const baselineRemove = baseline.removeItem.bind(baseline);
  baseline.setItem = (key, value) => { operations += 1; baselineSet(key, value); };
  baseline.removeItem = (key) => { operations += 1; baselineRemove(key); };
  own.bindLocalDataToUser(ANA, baseline);
  const expected = baseline.snapshot();

  const oldError = console.error;
  console.error = () => {};
  try {
    for (const after of [false, true]) {
      for (let failAt = 1; failAt <= operations; failAt += 1) {
        const s = copy();
        const set = s.setItem.bind(s);
        const remove = s.removeItem.bind(s);
        let count = 0;
        const fail = (operation) => {
          count += 1;
          if (count === failAt && !after) throw new Error("interrupted");
          operation();
          if (count === failAt && after) throw new Error("interrupted");
        };
        s.setItem = (key, value) => fail(() => set(key, value));
        s.removeItem = (key) => fail(() => remove(key));
        assert.equal(own.bindLocalDataToUser(ANA, s).result, "failed", `failure ${failAt}, after=${after}`);
        s.setItem = set;
        s.removeItem = remove;
        own.migrateStorage(s);
        assert.notEqual(own.bindLocalDataToUser(ANA, s).result, "failed", `recovery ${failAt}, after=${after}`);
        assert.deepEqual(s.snapshot(), expected, `data after recovery ${failAt}, after=${after}`);
        assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
        assert.deepEqual(s.snapshot(), snapshot, `original owner ${failAt}, after=${after}`);
      }
    }
  } finally {
    console.error = oldError;
  }
});

test("an old or corrupted pending marker remains blocked without changing data", () => {
  const s = new MemoryStorage();
  own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  s.setItem("devlife.binding.pending.v1", "1");
  const before = s.snapshot();
  const oldError = console.error;
  console.error = () => {};
  try {
    own.migrateStorage(s);
    assert.equal(own.bindLocalDataToUser(ANA, s).result, "failed");
    assert.deepEqual(s.snapshot(), before);
  } finally {
    console.error = oldError;
  }
});

test("recovery finishes the interrupted switch even when a different person signs in next", () => {
  const s = new MemoryStorage();
  own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  own.bindLocalDataToUser(ANA, s); learner(s, "ana");
  own.bindLocalDataToUser(ADMIN, s);
  const before = s.snapshot();
  const set = s.setItem.bind(s);
  s.setItem = (key, value) => {
    if (key.startsWith("devlife.stash.admin-1.")) throw new Error("quota");
    set(key, value);
  };
  const oldError = console.error;
  console.error = () => {};
  try {
    assert.equal(own.bindLocalDataToUser(ANA, s).result, "failed");
    s.setItem = set;
    assert.equal(own.bindLocalDataToUser(ADMIN, s).result, "switched");
    assert.deepEqual(s.snapshot(), before);
  } finally {
    console.error = oldError;
  }
});

test("a conflicting stored copy stops a switch without overwriting either value", () => {
  const s = new MemoryStorage();
  own.bindLocalDataToUser(ADMIN, s); learner(s, "admin");
  s.setItem("devlife.stash.admin-1.notes:java-vars", "outra nota");
  const oldError = console.error;
  console.error = () => {};
  try {
    assert.equal(own.bindLocalDataToUser(ANA, s).result, "failed");
    assert.equal(s.getItem("notes:java-vars"), "nota admin");
    assert.equal(s.getItem("devlife.stash.admin-1.notes:java-vars"), "outra nota");
    assert.equal(s.getItem("devlife.owner.v1"), "admin-1");
  } finally {
    console.error = oldError;
  }
});

test("startup stops before synchronization when account binding fails", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const binding = main.indexOf('if (bound.result === "failed")');
  const stop = main.indexOf("return;", binding);
  assert.ok(binding >= 0 && stop > binding && stop < main.indexOf("await startPersistence()"));
});

test("note conflict drafts stay isolated with their owner, like the notes they protect", () => {
  const s = new MemoryStorage(); shared(s);
  own.bindLocalDataToUser(ADMIN, s);
  s.setItem("notes:draft:java-vars", "rascunho do administrador");
  s.setItem("devlife.study_notes.draft.v1", "rascunho do Diário");

  own.bindLocalDataToUser(ANA, s);
  assert.equal(s.getItem("notes:draft:java-vars"), null);
  assert.equal(s.getItem("devlife.study_notes.draft.v1"), null);

  own.bindLocalDataToUser(ADMIN, s);
  assert.equal(s.getItem("notes:draft:java-vars"), "rascunho do administrador");
  assert.equal(s.getItem("devlife.study_notes.draft.v1"), "rascunho do Diário");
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
