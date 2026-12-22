import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The v3 engine's decisions, with a scripted server and an in-memory browser: what is sent, what is adopted,
// what is left alone. (The harness in ../harness runs the same engine against a real bridge.)

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const { createEngine, freshMeta } = await vite.ssrLoadModule("/src/persistence/syncEngine.ts");
const records = await vite.ssrLoadModule("/src/persistence/syncRecords.ts");

test.after(() => vite.close());

const empty = () => ({
  version: 1, createdAt: "2026-11-13T00:00:00.000Z",
  progress: { lastConceptId: null, concepts: {} }, timeline: { lessons: [] }, reviews: { history: {}, schedule: {} },
  practice: { results: {} }, notes: { concepts: {} }, mastery: { snapshotAt: "2026-11-13T00:00:00.000Z", concepts: {} },
});
const lesson = (percent, status = "IN_PROGRESS") => ({ currentTime: percent, duration: 100, watchedPercent: percent, status });
const seed = { currentTime: 0, duration: 0, watchedPercent: 100, status: "COMPLETED" };

// A browser: the data, the stores' reload counter and the saved meta.
function browser(initial = empty()) {
  const state = { data: initial, reloads: 0, meta: null };
  const deps = {
    readLocal: async () => structuredClone(state.data),
    writeLocal: async (snapshot) => { state.data = { ...empty(), ...structuredClone(snapshot) }; },
    emptySnapshot: empty,
    flush() {},
    reloadStores() { state.reloads += 1; },
    mastery: () => undefined,
    deviceId: () => "dev-1",
    loadMeta: () => state.meta,
    saveMeta: (meta) => { state.meta = structuredClone(meta); },
  };

  return { state, deps };
}

// A server that only answers what a test scripts.
function server({ snapshot = { headSeq: 0, epoch: 1, watermark: 0, records: [] }, push, changes } = {}) {
  const calls = { push: [], changes: [], snapshot: 0 };

  return {
    calls,
    client: {
      snapshot: async () => { calls.snapshot += 1; return snapshot; },
      changes: async (since, epoch) => { calls.changes.push([since, epoch]); return changes ? changes(since) : { headSeq: snapshot.headSeq, epoch: 1, resyncRequired: false, changes: [], hasMore: false, watermark: snapshot.headSeq }; },
      push: async (body) => { calls.push.push(body); return push(body); },
    },
  };
}

const ok = (body, extra = {}) => ({ headSeq: 5, epoch: 1, resyncRequired: false, changes: [], hasMore: false, watermark: 5, applied: 1, conflicts: 0, results: [], ...extra });

test("the app's own baseline (seeded lessons) never travels as a change; a real edit does", async () => {
  const b = browser();

  b.state.data.progress.concepts = { seeded: seed, studied: lesson(40) };

  const s = server({ push: (body) => ok(body, { results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "APPLIED", version: 1 })) }) });
  const result = await createEngine({ ...b.deps, client: s.client }).cycle("synced");

  assert.equal(s.calls.push.length, 1);
  assert.deepEqual(s.calls.push[0].ops.map((op) => op.key), ["studied"]);
  assert.equal(s.calls.push[0].ops[0].baseVersion, 0);
  assert.equal(result.pushed, 1);
  assert.equal(result.pending, 0, "and nothing is left waiting");
});

test("first contact: the server's records are adopted; what the browser has and the server does not is sent", async () => {
  const b = browser();

  b.state.data.notes.concepts = { mine: "only here" };

  const s = server({
    snapshot: { headSeq: 3, epoch: 1, watermark: 3, records: [{ section: "progress", key: "theirs", version: 2, value: lesson(70) }] },
    push: (body) => ok(body, { watermark: 3, headSeq: 3, results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "APPLIED", version: 1 })) }),
  });

  await createEngine({ ...b.deps, client: s.client }).cycle("synced");

  assert.equal(b.state.data.progress.concepts.theirs.watchedPercent, 70, "adopted");
  assert.equal(b.state.reloads, 1, "the stores were told, no page reload");
  assert.deepEqual(s.calls.push[0].ops.map((op) => `${op.section}|${op.key}`), ["notes|mine"]);
});

test("a feed change is adopted when the record is clean here, and left alone (sent from its old version) when edited here too", async () => {
  const b = browser();

  b.state.data.progress.concepts = { clean: lesson(10), dirty: lesson(10) };

  const meta = freshMeta();

  meta.watermark = 1;
  meta.head = 1;
  meta.epoch = 1;
  meta.records = { "progress|clean": [1, records.signatureOf(lesson(10))], "progress|dirty": [1, records.signatureOf(lesson(10))] };
  b.state.meta = meta;
  b.state.data.progress.concepts.dirty = lesson(20); // edited here, not sent yet

  const s = server({
    push: (body) => ok(body, {
      results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "MERGED", version: 3, value: lesson(60) })),
      changes: [{ seq: 4, section: "progress", key: "clean", kind: "UPSERT", version: 2, deviceId: "other", value: lesson(50) }, { seq: 5, section: "progress", key: "dirty", kind: "UPSERT", version: 2, deviceId: "other", value: lesson(60) }],
    }),
  });

  await createEngine({ ...b.deps, client: s.client }).cycle("synced");

  assert.equal(s.calls.push[0].ops.length, 1);
  assert.equal(s.calls.push[0].ops[0].key, "dirty");
  assert.equal(s.calls.push[0].ops[0].baseVersion, 1, "from the version this browser knew, so the server can tell it is concurrent");
  assert.equal(b.state.data.progress.concepts.clean.watchedPercent, 50);
  assert.equal(b.state.data.progress.concepts.dirty.watchedPercent, 60, "the merged value the server kept");
});

test("what the learner does WHILE the network answers is never overwritten", async () => {
  const b = browser();
  let calls = 0;
  const s = server({
    push: (body) => {
      calls += 1;

      if (calls > 1) {
        // the second round: the 90% is a normal edit from the version the server has now
        return ok(body, { results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "APPLIED", version: 3 })) });
      }

      b.state.data.progress.concepts.x = lesson(90); // the learner kept studying during the request

      return ok(body, { results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "MERGED", version: 2, value: lesson(30) })) });
    },
  });

  b.state.data.progress.concepts = { x: lesson(10) };

  const engine = createEngine({ ...b.deps, client: s.client });

  await engine.cycle("synced");

  assert.equal(s.calls.push.length, 2, "the newer edit went out in a later round");
  assert.equal(s.calls.push[1].ops[0].baseVersion, 2, "from the version the first answer gave");
  assert.equal(b.state.data.progress.concepts.x.watchedPercent, 90, "and kept");
});

test("a note in conflict is held: not sent again and NEVER replaced by the feed, not even by the text that won", async () => {
  const b = browser();

  b.state.data.notes.concepts = { n: "mine" };

  const meta = freshMeta();

  meta.watermark = 1;
  meta.head = 1;
  meta.epoch = 1;
  meta.records = { "notes|n": [1, records.signatureOf("base")] };
  b.state.meta = meta;

  const s = server({
    push: (body) => ok(body, {
      results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "CONFLICT", version: 2, conflictId: 7 })),
      changes: [{ seq: 2, section: "notes", key: "n", kind: "UPSERT", version: 2, deviceId: "other", value: "theirs" }],
      watermark: 2, headSeq: 2,
    }),
    changes: () => ({ headSeq: 4, epoch: 1, resyncRequired: false, hasMore: false, watermark: 4, changes: [{ seq: 4, section: "notes", key: "n", kind: "UPSERT", version: 3, deviceId: "other", value: "theirs, edited again" }] }),
  });
  const engine = createEngine({ ...b.deps, client: s.client });
  const first = await engine.cycle("synced");

  assert.equal(first.conflicts, 1);
  assert.deepEqual(engine.heldConflicts(), ["notes|n"]);
  assert.equal(b.state.meta.held["notes|n"].kind, "conflict");
  assert.equal(b.state.data.notes.concepts.n, "mine", "the text that won does not replace what the person wrote");
  assert.equal(s.calls.push.length, 1, "and it is not sent again in the same cycle");

  await engine.cycle("synced");
  assert.equal(s.calls.push.length, 1, "nor in the next");
  assert.equal(b.state.data.notes.concepts.n, "mine", "and a newer version from the feed does not replace it either");
});

test("resolveHeld: the agreed text is applied at once, the record is released, and it is not sent again", async () => {
  const b = browser();

  b.state.data.notes.concepts = { n: "mine" };

  const meta = freshMeta();

  meta.watermark = 3;
  meta.head = 3;
  meta.epoch = 1;
  meta.records = { "notes|n": [2, records.signatureOf("theirs")] };
  meta.held = { "notes|n": { sig: records.signatureOf("mine"), version: 2, kind: "conflict" } };
  b.state.meta = meta;

  const s = server();
  const engine = createEngine({ ...b.deps, client: s.client });
  const outcome = await engine.resolveHeld("notes|n", "merged by the person", 3, ["mine", "theirs"]);

  assert.equal(outcome, "applied");
  assert.equal(b.state.data.notes.concepts.n, "merged by the person");
  assert.equal(b.state.reloads, 1, "the stores read it again: no page reload");
  assert.deepEqual(engine.heldConflicts(), []);
  assert.deepEqual(b.state.meta.records["notes|n"], [3, records.signatureOf("merged by the person")]);
  assert.equal(await engine.pendingCount(), 0, "the agreed version is the baseline: nothing to send");
});

test("resolveHeld never overwrites a text that was edited while the person was deciding", async () => {
  const b = browser();

  b.state.data.notes.concepts = { n: "typed after the drawer opened" };

  const meta = freshMeta();

  meta.watermark = 3;
  meta.head = 3;
  meta.epoch = 1;
  meta.records = { "notes|n": [2, records.signatureOf("theirs")] };
  meta.held = { "notes|n": { sig: records.signatureOf("mine"), version: 2, kind: "conflict" } };
  b.state.meta = meta;

  const engine = createEngine({ ...b.deps, client: server().client });

  assert.equal(await engine.resolveHeld("notes|n", "merged", 3, ["mine", "theirs"]), "kept-edit");
  assert.equal(b.state.data.notes.concepts.n, "typed after the drawer opened");
  assert.deepEqual(engine.heldConflicts(), []);
  assert.equal(await engine.pendingCount(), 1, "it goes out as the change it is, from the version this browser knew");
});

test("releaseResolved: a conflict another device settled is adopted here; one that is still open stays held; an edited text is only released", async () => {
  const b = browser();

  b.state.data.notes.concepts = { settled: "mine 1", open: "mine 2", edited: "typed later" };

  const meta = freshMeta();

  meta.watermark = 9;
  meta.head = 9;
  meta.epoch = 1;
  meta.records = { "notes|settled": [2, "x"], "notes|open": [2, "x"], "notes|edited": [2, "x"] };
  meta.held = {
    "notes|settled": { sig: records.signatureOf("mine 1"), version: 2, kind: "conflict" },
    "notes|open": { sig: records.signatureOf("mine 2"), version: 2, kind: "conflict" },
    "notes|edited": { sig: records.signatureOf("mine 3"), version: 2, kind: "conflict" },
    "progress|rejected": { sig: "z", version: 1, kind: "rejected" },
  };
  b.state.meta = meta;

  const s = server({ snapshot: { headSeq: 9, epoch: 1, watermark: 9, records: [{ section: "notes", key: "settled", version: 4, value: "agreed text" }] } });
  const engine = createEngine({ ...b.deps, client: s.client });
  const applied = await engine.releaseResolved(new Set(["notes|open"]));

  assert.equal(applied, 1);
  assert.equal(b.state.data.notes.concepts.settled, "agreed text");
  assert.equal(b.state.data.notes.concepts.open, "mine 2");
  assert.equal(b.state.data.notes.concepts.edited, "typed later");
  assert.deepEqual(engine.heldConflicts(), ["notes|open"]);
  assert.ok(engine.meta().held["progress|rejected"], "a rejected record is not a conflict and is not released");
  assert.deepEqual(b.state.meta.records["notes|settled"], [4, records.signatureOf("agreed text")]);
});

test("forceResync keeps what was agreed and held, and the next cycle merges the snapshot", async () => {
  const b = browser();

  b.state.data.notes.concepts = { n: "mine" };

  const meta = freshMeta();

  meta.watermark = 5;
  meta.head = 5;
  meta.epoch = 1;
  meta.records = { "notes|n": [1, records.signatureOf("base")] };
  meta.held = { "notes|n": { sig: records.signatureOf("mine"), version: 2, kind: "conflict" } };
  b.state.meta = meta;

  const s = server({ snapshot: { headSeq: 6, epoch: 1, watermark: 6, records: [{ section: "notes", key: "n", version: 2, value: "theirs" }, { section: "progress", key: "p", version: 1, value: lesson(20) }] } });
  const engine = createEngine({ ...b.deps, client: s.client });

  engine.forceResync();
  assert.equal(engine.meta().watermark, null);

  const result = await engine.cycle("synced");

  assert.equal(s.calls.snapshot, 1);
  assert.equal(b.state.data.progress.concepts.p.watchedPercent, 20, "what was missing arrived");
  assert.equal(b.state.data.notes.concepts.n, "mine", "the held text was not replaced");
  assert.deepEqual(engine.heldConflicts(), ["notes|n"]);
  assert.equal(s.calls.push.length, 0, "and nothing was sent");
  assert.equal(result.watermark, 6);
});

test("a duplicate answer for something that was merged makes the browser adopt what the server kept", async () => {
  const b = browser();

  b.state.data.progress.concepts = { x: lesson(10) };

  const s = server({ push: (body) => ok(body, { results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "DUPLICATE", version: 4, value: lesson(77) })) }) });

  await createEngine({ ...b.deps, client: s.client }).cycle("synced");
  assert.equal(b.state.data.progress.concepts.x.watchedPercent, 77);
});

test("the same change retried keeps the same operation id (the server answers DUPLICATE instead of applying twice)", async () => {
  const b = browser();

  b.state.data.progress.concepts = { x: lesson(10) };

  const ids = [];
  const s = server({ push: (body) => { ids.push(body.ops[0].opId); throw new Error("network down"); } });
  const engine = createEngine({ ...b.deps, client: s.client });

  await assert.rejects(engine.cycle("synced"));
  await assert.rejects(engine.cycle("synced"));
  assert.equal(ids[0], ids[1]);
});

test("offline edits stay pending and are pushed unchanged after the connection returns", async () => {
  const b = browser();
  b.state.data.progress.concepts = { x: lesson(35) };
  let online = false;
  const calls = [];
  const s = server({
    push: (body) => {
      calls.push(body);
      if (!online) throw new Error("network down");
      return ok(body, {
        results: body.ops.map((op) => ({
          opId: op.opId,
          section: op.section,
          key: op.key,
          status: "APPLIED",
          version: 1,
        })),
      });
    },
  });
  const engine = createEngine({ ...b.deps, client: s.client });

  await assert.rejects(engine.cycle("offline"));
  assert.equal(await engine.pendingCount(), 1);
  assert.equal(b.state.data.progress.concepts.x.watchedPercent, 35);

  online = true;
  const result = await engine.cycle("online");

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].ops, calls[1].ops, "the offline operation is retried intact");
  assert.equal(result.pending, 0);
  assert.equal(await engine.pendingCount(), 0);
  assert.equal(b.state.data.progress.concepts.x.watchedPercent, 35);
});

test("the server says the position is gone (resyncRequired): the browser starts again from a snapshot and loses nothing", async () => {
  const b = browser();

  b.state.data.progress.concepts = { x: lesson(10) };

  const meta = freshMeta();

  meta.watermark = 9;
  meta.head = 9;
  meta.epoch = 1;
  meta.records = { "progress|x": [1, records.signatureOf(lesson(10))] };
  b.state.meta = meta;

  const s = server({ snapshot: { headSeq: 2, epoch: 2, watermark: 2, records: [{ section: "progress", key: "x", version: 1, value: lesson(10) }, { section: "progress", key: "y", version: 1, value: lesson(20) }] }, changes: (since) => ({ headSeq: 2, epoch: 2, resyncRequired: since > 2, changes: [], hasMore: false, watermark: since > 2 ? 9 : 2 }) });
  const result = await createEngine({ ...b.deps, client: s.client }).cycle("synced");

  assert.equal(s.calls.snapshot, 1);
  assert.equal(b.state.data.progress.concepts.y.watchedPercent, 20);
  assert.equal(b.state.data.progress.concepts.x.watchedPercent, 10);
  assert.equal(result.watermark, 2);
  assert.equal(b.state.meta.epoch, 2);
});

test("records: explode/with round trip, and the seed signature", () => {
  const data = empty();

  data.progress = { lastConceptId: "b", concepts: { a: seed, b: lesson(5) } };
  data.timeline.lessons = [{ conceptId: "b", startedAt: "2026-11-01T00:00:00.000Z" }];
  data.reviews.schedule = { b: { lastReviewedAt: null, lastInteractionAt: null, reviewCount: 0, successfulReviews: 0, failedReviews: 0, reviewScore: 0 } };
  data.notes.concepts = { b: "x", blank: "   " };

  const all = records.explodeSnapshot(data);

  assert.deepEqual([...all.keys()].sort(), ["notes|b", "progress|@last", "progress|a", "progress|b", "reviews|b", "timeline|b"]);
  assert.equal(records.isSeed(all.get("progress|a")), true);
  assert.equal(records.isSeed(all.get("progress|b")), false);

  const rewritten = records.withRecords(data, new Map([["progress|b", lesson(50)], ["notes|b", null], ["progress|@last", { conceptId: "a" }]]), empty());

  assert.equal(rewritten.progress.concepts.b.watchedPercent, 50);
  assert.equal(rewritten.notes.concepts.b, undefined);
  assert.equal(rewritten.progress.lastConceptId, "a");
  assert.equal(records.signatureOf({ b: 1, a: 2 }), records.signatureOf({ a: 2, b: 1 }), "key order does not matter");
});

const emptyReview = { schedule: { lastReviewedAt: null, lastInteractionAt: "2026-11-14T10:00:00.000Z", reviewCount: 0, successfulReviews: 0, failedReviews: 0, reviewScore: 0 }, history: [] };

test("the review records the app stamps on the course baseline never travel; real reviews and studied lessons' records do", async () => {
  const b = browser();

  b.state.data.progress.concepts = { seeded: seed, studied: lesson(40), reviewed: seed };
  b.state.data.reviews.schedule = {
    seeded: emptyReview.schedule, // reviewService.seedBaseline: "now" on a lesson that is only the baseline
    studied: emptyReview.schedule, // watched here: the interaction is real
    reviewed: { ...emptyReview.schedule, reviewCount: 1, successfulReviews: 1, lastReviewedAt: "2026-11-14T11:00:00.000Z", reviewScore: 0.6 },
  };
  b.state.data.reviews.history = { reviewed: [{ at: "2026-11-14T11:00:00.000Z", outcome: "passed", correct: 3, total: 3, scoreBefore: 0, scoreAfter: 0.6 }] };

  const s = server({ push: (body) => ok(body, { results: body.ops.map((op) => ({ opId: op.opId, section: op.section, key: op.key, status: "APPLIED", version: 1 })) }) });
  const engine = createEngine({ ...b.deps, client: s.client });

  await engine.cycle("synced");

  const sent = s.calls.push[0].ops.map((op) => `${op.section}|${op.key}`).sort();

  assert.deepEqual(sent, ["progress|studied", "reviews|reviewed", "reviews|studied"], "the baseline review of 'seeded' stayed home");
  assert.equal(await engine.pendingCount(), 0);
});

test("a baseline review that differs from the server's copy is still not sent (two fresh devices never conflict over it)", async () => {
  const b = browser();

  b.state.data.progress.concepts = { seeded: seed };
  b.state.data.reviews.schedule = { seeded: emptyReview.schedule };

  const meta = freshMeta();

  meta.watermark = 3;
  meta.head = 3;
  meta.epoch = 1;
  meta.records = { "reviews|seeded": [1, "an-older-signature-from-another-device"] };
  b.state.meta = meta;

  const s = server({ push: (body) => ok(body) });

  await createEngine({ ...b.deps, client: s.client }).cycle("synced");
  assert.equal(s.calls.push.length, 0, "nothing to send");
});
