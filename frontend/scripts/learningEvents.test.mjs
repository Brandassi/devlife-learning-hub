import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The learning event dispatcher with a scripted bridge and an in-memory browser: what is queued, what is sent, what
// is kept when the network is away, and what is never sent twice as a different event.

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const { createEventDispatcher, crossedMilestone, EVENTS_KEY } = await vite.ssrLoadModule("/src/persistence/learningEventDispatcher.ts");
const { StorageError } = await vite.ssrLoadModule("/src/persistence/errors.ts");

test.after(() => vite.close());

// A browser's localStorage key, a clock and an id counter.
function rig(overrides = {}) {
  const state = { storage: null, clock: 1_000_000, ids: 0, sent: [], failWith: null, answer: null, writes: 0 };
  const deps = {
    read: () => state.storage,
    write: (value) => { state.writes += 1; state.storage = value; },
    now: () => state.clock,
    newId: () => `id-${String(++state.ids).padStart(8, "0")}`,
    send: async (events) => {
      state.sent.push(events.map((event) => event.id));

      if (state.failWith) {
        throw state.failWith;
      }

      return state.answer ? state.answer(events) : { accepted: events.length, duplicates: 0, rejected: 0, results: events.map((event, index) => ({ index, id: event.id, status: "ACCEPTED" })) };
    },
    ...overrides,
  };
  const dispatcher = createEventDispatcher(deps, state.options);

  return { state, dispatcher, make: (options) => createEventDispatcher(deps, options) };
}

const milestone = (percent) => ({ eventType: "VIDEO_MILESTONE", conceptId: "c1", payload: { percent } });
const unreachable = () => new StorageError("SERVER_UNREACHABLE", "o servidor não respondeu");

test("record keeps the event in the browser's storage at once, in order, with an id, a time and a null concept when there is none", () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));
  state.clock += 5_000;
  dispatcher.record({ eventType: "SESSION_FOCUS_TICK", payload: { seconds: 30 } });

  const stored = JSON.parse(state.storage);

  assert.equal(stored.version, 1);
  assert.deepEqual(stored.events.map((event) => [event.id, event.eventType, event.conceptId]), [["id-00000001", "VIDEO_MILESTONE", "c1"], ["id-00000002", "SESSION_FOCUS_TICK", null]]);
  assert.equal(stored.events[0].occurredAt, new Date(1_000_000).toISOString());
  assert.equal(stored.events[1].occurredAt, new Date(1_005_000).toISOString());
  assert.deepEqual(stored.events[1].payload, { seconds: 30 });
  assert.equal(EVENTS_KEY, "devlife.events.v1");
});

test("flush sends the queue in order and empties it; an event recorded WHILE the request was in flight stays", async () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));
  dispatcher.record(milestone(50));
  let studied = false;

  state.answer = (events) => {
    if (!studied) {
      studied = true;
      dispatcher.record(milestone(75)); // the learner kept studying during the first request
    }

    return { accepted: events.length, duplicates: 0, rejected: 0, results: events.map((event, index) => ({ index, id: event.id, status: "ACCEPTED" })) };
  };

  const first = await dispatcher.flush();

  // The flush goes on until the queue is empty, so the event recorded during the first request went in the second.
  assert.equal(first.sent, 3);
  assert.equal(first.error, null);
  assert.deepEqual(state.sent[0], ["id-00000001", "id-00000002"], "the first request carried what was waiting");
  assert.deepEqual(state.sent[1], ["id-00000003"], "the event recorded while it was in flight went right after, not lost");
  assert.equal(dispatcher.depth(), 0);
});

test("OFFLINE: the bridge is unreachable, nothing is lost, the next tick waits (backoff), and once it is back everything goes, with the SAME ids", async () => {
  const { state, dispatcher } = rig();

  for (const percent of [25, 50, 75]) {
    dispatcher.record(milestone(percent));
  }

  state.failWith = unreachable();

  const failed = await dispatcher.flush();

  assert.equal(failed.error, "SERVER_UNREACHABLE");
  assert.equal(failed.sent, 0);
  assert.equal(failed.remaining, 3, "all three are still queued");
  assert.equal(dispatcher.stats().failures, 1);
  assert.equal(dispatcher.stats().lastError, "SERVER_UNREACHABLE");

  const calls = state.sent.length;

  assert.equal(await dispatcher.tick(), null, "the periodic tick respects the pause");
  assert.equal(state.sent.length, calls, "and sends nothing");

  state.clock += 14_000;
  assert.equal(await dispatcher.tick(), null, "still inside the pause (15 s)");

  state.clock += 2_000;
  assert.equal((await dispatcher.tick()).error, "SERVER_UNREACHABLE", "after the pause it tries again, and fails again");
  assert.equal(dispatcher.stats().failures, 2);

  state.failWith = null; // the network is back
  state.clock += 1_000;

  const back = await dispatcher.flushNow(); // `online` event: no waiting

  assert.equal(back.sent, 3);
  assert.equal(back.remaining, 0);
  assert.equal(dispatcher.stats().failures, 0, "the failure counter resets");
  assert.deepEqual(state.sent[state.sent.length - 1], ["id-00000001", "id-00000002", "id-00000003"], "the same events, the same ids, in the same order");
});

test("the pause after failures grows (15 s, 30 s, 60 s, 120 s) and never passes two minutes", async () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));
  state.failWith = unreachable();
  await dispatcher.flushNow(); // the first failure, at t = 0

  const pauses = [];

  for (let failure = 0; failure < 7; failure += 1) {
    const from = state.clock;

    // the periodic tick, once a second, until it is allowed to try again (and fails again)
    while ((await dispatcher.tick()) === null) {
      state.clock += 1_000;
    }

    pauses.push((state.clock - from) / 1000);
  }

  assert.deepEqual(pauses, [15, 30, 60, 120, 120, 120, 120]);
});

test("a lost answer: the bridge stored the events but the reply never came; they go again and the DUPLICATE answer settles them", async () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));
  dispatcher.record(milestone(50));
  state.failWith = unreachable(); // the reply is lost

  assert.equal((await dispatcher.flush()).remaining, 2);

  state.failWith = null;
  state.answer = (events) => ({ accepted: 0, duplicates: events.length, rejected: 0, results: events.map((event, index) => ({ index, id: event.id, status: "DUPLICATE" })) });

  const again = await dispatcher.flush();

  assert.equal(again.remaining, 0, "DUPLICATE settles them");
  assert.deepEqual(state.sent[0], state.sent[1], "the same ids went twice");
});

test("an event the bridge REJECTS is forgotten (it will never be valid) and counted; the others are settled normally", async () => {
  const { state, dispatcher } = rig();
  const warn = console.warn;
  const warnings = [];

  console.warn = (message) => warnings.push(message);
  dispatcher.record(milestone(25));
  dispatcher.record({ eventType: "NOTE_TAKEN", conceptId: "c1", payload: { action: "bad" } });
  dispatcher.record(milestone(50));
  state.answer = (events) => ({ accepted: 2, duplicates: 0, rejected: 1, results: events.map((event, index) => ({ index, id: event.id, status: index === 1 ? "REJECTED" : "ACCEPTED", ...(index === 1 ? { error: "action must be 'created' or 'edited'" } : {}) })) });

  const result = await dispatcher.flush();

  console.warn = warn;
  assert.deepEqual([result.sent, result.rejected, result.remaining], [2, 1, 0]);
  assert.equal(dispatcher.stats().rejected, 1);
  assert.ok(warnings.some((message) => message.includes("action must be")));
});

test("a batch the bridge calls malformed (400/413) is dropped so it cannot block the queue for ever; the next batch still goes", async () => {
  const { state, make } = rig();
  const dispatcher = make({ batchSize: 2 });
  let call = 0;

  for (let i = 0; i < 4; i += 1) {
    dispatcher.record(milestone(25));
  }

  state.answer = (events) => {
    call += 1;

    if (call === 1) {
      throw new StorageError("INVALID_DATA", "send a list of events");
    }

    return { accepted: events.length, duplicates: 0, rejected: 0, results: events.map((event, index) => ({ index, id: event.id, status: "ACCEPTED" })) };
  };

  const result = await dispatcher.flush();

  assert.equal(result.dropped, 2);
  assert.equal(result.sent, 2);
  assert.equal(result.remaining, 0);
  assert.equal(dispatcher.stats().dropped, 2);
});

test("a long queue goes in batches of 100; a failure in the middle keeps the rest, in order", async () => {
  const { state, dispatcher } = rig();

  for (let i = 0; i < 250; i += 1) {
    dispatcher.record(milestone(25));
  }

  let call = 0;

  state.answer = (events) => {
    call += 1;

    if (call === 2) {
      throw unreachable();
    }

    return { accepted: events.length, duplicates: 0, rejected: 0, results: events.map((event, index) => ({ index, id: event.id, status: "ACCEPTED" })) };
  };

  const result = await dispatcher.flush();

  assert.deepEqual(state.sent.map((ids) => ids.length), [100, 100]);
  assert.equal(result.sent, 100);
  assert.equal(result.remaining, 150);
  assert.equal(dispatcher.queued()[0].id, "id-00000101", "the first one left is the 101st");

  state.answer = null;
  await dispatcher.flushNow();
  assert.deepEqual(state.sent.slice(2).map((ids) => ids.length), [100, 50]);
  assert.equal(dispatcher.depth(), 0);
});

test("two flushes asked at once are one flush", async () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));

  const [a, b] = await Promise.all([dispatcher.flush(), dispatcher.flush()]);

  assert.equal(state.sent.length, 1);
  assert.equal(a, b, "the same promise's result");
});

test("an answer that settles nothing does not loop for ever: the queue stays and it tries later", async () => {
  const { state, dispatcher } = rig();

  dispatcher.record(milestone(25));
  state.answer = () => ({ accepted: 0, duplicates: 0, rejected: 0, results: [] });

  const result = await dispatcher.flush();

  assert.equal(state.sent.length, 1, "one request, not an endless loop");
  assert.equal(result.remaining, 1);
  assert.equal(result.error, "INTERNAL");
});

test("the queue is capped: past the cap the oldest FOCUS ticks go first, then the oldest of the rest; the count says how many", () => {
  const { make } = rig();
  const dispatcher = make({ maxQueue: 6 });

  dispatcher.record(milestone(25));

  for (let i = 0; i < 4; i += 1) {
    dispatcher.record({ eventType: "SESSION_FOCUS_TICK", payload: { seconds: 30 } });
  }

  dispatcher.record(milestone(50));
  assert.equal(dispatcher.depth(), 6);
  dispatcher.record(milestone(75));
  assert.equal(dispatcher.depth(), 6);
  assert.equal(dispatcher.queued().filter((event) => event.eventType === "VIDEO_MILESTONE").length, 3, "no milestone was lost");
  assert.equal(dispatcher.queued().filter((event) => event.eventType === "SESSION_FOCUS_TICK").length, 3, "a focus tick was");
  assert.equal(dispatcher.stats().overflowed, 1);

  for (let i = 0; i < 3; i += 1) {
    dispatcher.record(milestone(100));
  }

  assert.equal(dispatcher.queued().filter((event) => event.eventType === "SESSION_FOCUS_TICK").length, 0, "all ticks went before any real event");
  assert.equal(dispatcher.depth(), 6);
});

test("an unreadable queue is an empty one and a full storage never throws into the lesson", async () => {
  const broken = rig({ read: () => "{ this is not json", write: () => { throw new Error("QuotaExceededError"); } });

  assert.equal(broken.dispatcher.depth(), 0);
  assert.doesNotThrow(() => broken.dispatcher.record(milestone(25)));
  assert.equal((await broken.dispatcher.flush()).sent, 0);

  const wrong = rig({ read: () => JSON.stringify({ version: 2, events: [{ id: "x" }] }) });

  assert.equal(wrong.dispatcher.depth(), 0, "a queue of another version is ignored, not misread");
});

test("what is queued is exactly what an owner's browser holds: a second dispatcher on the same storage sees the same queue (a page reload loses nothing)", async () => {
  const { state, dispatcher, make } = rig();

  dispatcher.record(milestone(25));
  dispatcher.record(milestone(50));

  const afterReload = make();

  assert.equal(afterReload.depth(), 2);
  assert.equal((await afterReload.flush()).sent, 2);
  assert.equal(dispatcher.depth(), 0);
  assert.equal(state.sent.length, 1);
});

test("crossedMilestone: the highest checkpoint crossed, once; a seek is one event, not three", () => {
  assert.equal(crossedMilestone(0, 10), null);
  assert.equal(crossedMilestone(1, 25), 25);
  assert.equal(crossedMilestone(24.9, 25.1), 25);
  assert.equal(crossedMilestone(25, 40), null, "already past 25");
  assert.equal(crossedMilestone(30, 55), 50);
  assert.equal(crossedMilestone(0, 80), 75, "a seek from the start to 80 % is the 75 checkpoint, once");
  assert.equal(crossedMilestone(0, 100), 100);
  assert.equal(crossedMilestone(99, 100), 100);
  assert.equal(crossedMilestone(100, 100), null, "a finished lesson watched again records nothing");
  assert.equal(crossedMilestone(60, 55), null, "going backwards is not progress");
});
