import { persistenceConfig, usesJavaBridge } from "./config";
import { StorageError, toStorageError } from "./errors";
import type { StorageErrorCode } from "./errors";
import { request } from "./MySqlStorageProvider";

// The learning event dispatcher (Sprint 26): what the learner DOES, sent to the bridge as immutable events.
//
//   record()  puts an event in a queue kept in this browser (localStorage), at once, whatever the network is doing.
//   flush()   sends the queue in batches. It runs by itself every 15 s, when the network comes back, when the page is
//             hidden and when a lesson is left; a failure leaves everything in the queue and tries again later with a
//             growing pause. Nothing is dropped because the bridge is away.
//
// The bridge is idempotent (every event has an id, sending a batch again stores nothing twice), so "at least once" is
// safe: when an answer is lost the same events go again and are told apart. The queue is a personal key of the browser
// (devlife.events.v1): when somebody else signs in it is set aside with its owner (see localOwnership), so one
// person's events are never sent under another's session.
//
// This file must not import the stores (they read the browser's storage when first imported): the stores import this.

type LearningEventType =
  | "LESSON_STARTED"
  | "VIDEO_MILESTONE"
  | "EXERCISE_SUBMITTED"
  | "REVIEW_PASSED"
  | "REVIEW_FAILED"
  | "NOTE_TAKEN"
  | "SESSION_FOCUS_TICK";

export interface LearningEventInput {
  eventType: LearningEventType;
  conceptId?: string | null;
  payload?: Record<string, unknown>;
}

// What is waiting in the queue, and what is sent.
interface QueuedEvent {
  id: string;
  eventType: LearningEventType;
  conceptId: string | null;
  occurredAt: string;
  payload: Record<string, unknown>;
}

type EventStatus = "ACCEPTED" | "DUPLICATE" | "REJECTED";

interface BatchResponse {
  accepted: number;
  duplicates: number;
  rejected: number;
  results: Array<{ index: number; id: string | null; status: EventStatus; error?: string }>;
}

export interface FlushResult {
  // Sent now (stored or already stored) and refused for good (the bridge says the event is invalid).
  sent: number;
  rejected: number;
  // Dropped because the bridge refused the whole batch as malformed (never expected: the client builds valid ones).
  dropped: number;
  remaining: number;
  // Why it stopped early, when it did.
  error: StorageErrorCode | null;
}

interface DispatcherStats {
  queued: number;
  sent: number;
  rejected: number;
  dropped: number;
  overflowed: number;
  failures: number;
  lastFlushAt: string | null;
  lastError: StorageErrorCode | null;
}

interface DispatcherDeps {
  read(): string | null;
  write(value: string): void;
  send(events: QueuedEvent[]): Promise<BatchResponse>;
  now(): number;
  newId(): string;
}

interface DispatcherOptions {
  batchSize: number;
  // Beyond this many waiting events the oldest focus ticks go first, then the oldest of the rest.
  maxQueue: number;
  maxBackoffMs: number;
  baseBackoffMs: number;
}

const DEFAULTS: DispatcherOptions = { batchSize: 100, maxQueue: 5_000, maxBackoffMs: 120_000, baseBackoffMs: 15_000 };

export const EVENTS_KEY = "devlife.events.v1";

export const VIDEO_MILESTONES = [25, 50, 75, 100] as const;

// The checkpoint a video just reached: the HIGHEST one crossed between two readings of how much was watched, or null.
// Jumping from 0 to 80 % (a seek) is one event, 75, not three: the history says where the learner got to, and a seek
// bar would otherwise inflate it.
export function crossedMilestone(before: number, after: number): (typeof VIDEO_MILESTONES)[number] | null {
  let reached: (typeof VIDEO_MILESTONES)[number] | null = null;

  for (const milestone of VIDEO_MILESTONES) {
    if (before < milestone && after >= milestone) {
      reached = milestone;
    }
  }

  return reached;
}

// A failure the same batch would meet again however many times it is sent.
function isPermanent(code: StorageErrorCode): boolean {
  return code === "INVALID_DATA" || code === "PAYLOAD_TOO_LARGE";
}

interface Stored {
  version: 1;
  events: QueuedEvent[];
}

export function createEventDispatcher(deps: DispatcherDeps, options: Partial<DispatcherOptions> = {}) {
  const config = { ...DEFAULTS, ...options };
  const stats = { sent: 0, rejected: 0, dropped: 0, overflowed: 0, failures: 0, lastFlushAt: null as string | null, lastError: null as StorageErrorCode | null };
  let nextAttemptAt = 0;
  let inFlight: Promise<FlushResult> | null = null;

  function load(): QueuedEvent[] {
    try {
      const raw = deps.read();
      const parsed: Partial<Stored> | null = raw === null ? null : JSON.parse(raw);

      if (parsed?.version === 1 && Array.isArray(parsed.events)) {
        return parsed.events.filter((event): event is QueuedEvent => typeof event?.id === "string" && typeof event.eventType === "string" && typeof event.occurredAt === "string");
      }
    } catch {
      // An unreadable queue is an empty one: the events in it cannot be recovered, but nothing else depends on it.
    }

    return [];
  }

  function save(events: QueuedEvent[]): void {
    try {
      deps.write(JSON.stringify({ version: 1, events } satisfies Stored));
    } catch {
      // Quota or privacy mode: the event is lost with the page, which is better than breaking the lesson.
    }
  }

  function record(input: LearningEventInput): void {
    const event: QueuedEvent = {
      id: deps.newId(),
      eventType: input.eventType,
      conceptId: input.conceptId ?? null,
      occurredAt: new Date(deps.now()).toISOString(),
      payload: input.payload ?? {},
    };
    let queue = [...load(), event];

    if (queue.length > config.maxQueue) {
      const excess = queue.length - config.maxQueue;
      const ticks = queue.filter((item) => item.eventType === "SESSION_FOCUS_TICK").slice(0, excess);
      const doomed = new Set(ticks.map((item) => item.id));

      queue.slice(0, excess - ticks.length).forEach((item) => doomed.add(item.id));
      queue = queue.filter((item) => !doomed.has(item.id));
      stats.overflowed += doomed.size;
    }

    save(queue);
  }

  // Takes the answered events out of the queue (it is read again: events recorded while the request was in flight stay).
  function forget(ids: ReadonlySet<string>): void {
    save(load().filter((event) => !ids.has(event.id)));
  }

  async function run(): Promise<FlushResult> {
    const result: FlushResult = { sent: 0, rejected: 0, dropped: 0, remaining: 0, error: null };

    for (;;) {
      const batch = load().slice(0, config.batchSize);

      if (batch.length === 0) {
        break;
      }

      let answer: BatchResponse;

      try {
        answer = await deps.send(batch);
      } catch (error) {
        const failure = toStorageError(error);

        if (isPermanent(failure.code)) {
          // The bridge says this very batch is malformed: sending it again changes nothing.
          forget(new Set(batch.map((event) => event.id)));
          result.dropped += batch.length;
          stats.dropped += batch.length;
          continue;
        }

        stats.failures += 1;
        stats.lastError = failure.code;
        result.error = failure.code;
        nextAttemptAt = deps.now() + Math.min(config.maxBackoffMs, config.baseBackoffMs * 2 ** Math.min(stats.failures - 1, 6));
        break;
      }

      // Every event the answer covers is settled: stored now, stored before, or invalid for good.
      const answered = new Set<string>();

      for (const item of answer.results) {
        const event = batch[item.index];

        if (event !== undefined) {
          answered.add(event.id);
        }

        if (item.status === "REJECTED") {
          result.rejected += 1;
          stats.rejected += 1;
          console.warn(`DevLife: o servidor recusou um evento de aprendizado: ${item.error ?? "inválido"}`);
        } else {
          result.sent += 1;
          stats.sent += 1;
        }
      }

      if (answered.size === 0) {
        // An answer that settles nothing would loop for ever: leave the queue and try later.
        stats.failures += 1;
        result.error = "INTERNAL";
        nextAttemptAt = deps.now() + config.baseBackoffMs;
        break;
      }

      forget(answered);
      stats.failures = 0;
      stats.lastError = null;
      nextAttemptAt = 0;
    }

    stats.lastFlushAt = new Date(deps.now()).toISOString();
    result.remaining = load().length;

    return result;
  }

  // One flush at a time: asking while one is running returns that one.
  function flush(): Promise<FlushResult> {
    inFlight ??= run().finally(() => {
      inFlight = null;
    });

    return inFlight;
  }

  // The periodic one: respects the pause after a failure and does nothing when there is nothing to send.
  function tick(): Promise<FlushResult | null> {
    if (deps.now() < nextAttemptAt || load().length === 0) {
      return Promise.resolve(null);
    }

    return flush();
  }

  return {
    record,
    flush,
    tick,
    // The network is back, or the person is leaving: no waiting for the pause to end.
    flushNow(): Promise<FlushResult> {
      nextAttemptAt = 0;

      return flush();
    },
    depth: (): number => load().length,
    queued: (): QueuedEvent[] => load(),
    stats: (): DispatcherStats => ({ ...stats, queued: load().length }),
  };
}

// The browser's own ------------------------------------------------------------------------------------------

const FLUSH_EVERY_MS = Number(import.meta.env.VITE_EVENTS_FLUSH_MS) > 0 ? Number(import.meta.env.VITE_EVENTS_FLUSH_MS) : 15_000;
// The bridge (mysql, hybrid) or Cloud Firestore (firebase) keeps the events; in local mode there is nowhere to send them.
const enabled = persistenceConfig.mode !== "local";

function newId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function sendToBridge(events: QueuedEvent[]): Promise<BatchResponse> {
  if (persistenceConfig.mode === "firebase") {
    return (await import("./firestore/firestoreEvents")).sendEventsToFirestore(events);
  }

  const body = events.map(({ id, eventType, conceptId, occurredAt, payload }) => ({ id, eventType, conceptId, occurredAt, payload }));
  const answer = (await request(`${persistenceConfig.apiUrl}/api/events/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    timeoutMs: 15_000,
  })) as Partial<BatchResponse> | null;

  if (!Array.isArray(answer?.results)) {
    throw new StorageError("INTERNAL", "A resposta do servidor de eventos não tem resultados");
  }

  return answer as BatchResponse;
}

const dispatcher = createEventDispatcher({
  read: () => window.localStorage.getItem(EVENTS_KEY),
  write: (value) => window.localStorage.setItem(EVENTS_KEY, value),
  send: sendToBridge,
  now: () => Date.now(),
  newId,
});

// In local mode there is no bridge to send to, so nothing is kept either.
export function recordLearningEvent(input: LearningEventInput): void {
  if (enabled) {
    dispatcher.record(input);
  }
}

export function flushLearningEvents(): Promise<FlushResult> {
  return enabled ? dispatcher.flushNow() : Promise.resolve({ sent: 0, rejected: 0, dropped: 0, remaining: 0, error: null });
}

export function getLearningEventStats(): DispatcherStats {
  return dispatcher.stats();
}

let started = false;

// Every 15 s, when the network returns, when the page is hidden. Called once, after the sign-in.
export function startLearningEvents(): void {
  if (!enabled || started) {
    return;
  }

  started = true;
  window.setInterval(() => void dispatcher.tick(), FLUSH_EVERY_MS);
  window.addEventListener("online", () => void dispatcher.flushNow());
  window.addEventListener("pagehide", () => void dispatcher.flushNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void dispatcher.flushNow();
    }
  });
  void dispatcher.tick();
}

// What the learner did in a period (the bridge's own aggregation).
interface LearningSummary {
  since: string;
  until: string;
  totalEvents: number;
  focusSeconds: number;
  focusMinutes: number;
  byType: Record<LearningEventType, number>;
  conceptsTouched: number;
  concepts: Array<{ conceptId: string; events: number; lastAt: string }>;
  lastEventAt: string | null;
}

export async function fetchLearningSummary(since?: string, until?: string): Promise<LearningSummary> {
  if (!usesJavaBridge()) {
    throw new StorageError("STORAGE_DISABLED", "O resumo de aprendizagem depende do servidor Java e não existe no modo Firebase");
  }

  const query = [since === undefined ? null : `since=${encodeURIComponent(since)}`, until === undefined ? null : `until=${encodeURIComponent(until)}`].filter(Boolean).join("&");

  return (await request(`${persistenceConfig.apiUrl}/api/events/summary${query === "" ? "" : `?${query}`}`)) as LearningSummary;
}

export async function fetchLearningFocusTotal(): Promise<number> {
  if (persistenceConfig.mode === "local") {
    return 0;
  }

  if (persistenceConfig.mode === "firebase") {
    return (await import("./firestore/firestoreEvents")).focusTotalFromFirestore();
  }

  const result = (await request(`${persistenceConfig.apiUrl}/api/events/focus-total`)) as {
    focusSeconds: number;
  };

  if (!Number.isSafeInteger(result.focusSeconds) || result.focusSeconds < 0) {
    throw new StorageError("INVALID_DATA", "O servidor retornou um total de foco inválido");
  }

  return result.focusSeconds;
}
