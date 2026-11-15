# Learning event store (Sprint 26)

The relational tables say where the learner **is** (progress and notes); the event store says what they **did** and when.
Every study action is an **immutable event in time**, including the focus ticks used by corporate analytics.

```
app services ──record()──► queue in the browser (devlife.events.v1) ──flush──► POST /api/events/batch ──► learning_events
 (progress, practice,        survives refresh and outages                        idempotent, one transaction     append-only
  review, notes, focus)      every 15 s · online · page hidden · lesson left
```

## Table (migration 4)

`learning_events`: `id`, `user_id` (FK, NOT NULL), `client_id`, `device_id`, `event_type`, `concept_id`, `occurred_at`,
`received_at`, `payload` (JSON). Indexes `ix_events_user_time (user_id, occurred_at)`, `ix_events_user_concept (user_id, concept_id)`,
`uq_events_client (user_id, client_id)`, `ix_events_received`. A CHECK limits `event_type` to the seven types.

Two columns are not in the brief and are needed: **`client_id`** (the id the device gave the event; the unique key is what makes a
retry harmless) and **`received_at`** (when the bridge stored it: an offline device sends old events late, so throughput is
measured on this, not on `occurred_at`). `device_id` is the device of the **session**, never a value from the request.

Migration 4 is additive and idempotent (the table comes from `schema.sql`, the migration records it in `schema_migrations`);
`Preflight` blocks the startup of a database that has not got it: run `npm run devlife:migrate` (nothing is changed or deleted).

## Events (strict payload per type; an unknown field is refused)

| type | when | payload |
|---|---|---|
| `LESSON_STARTED` | the first play of a lesson | `{source?}` |
| `VIDEO_MILESTONE` | the video passes 25, 50, 75 or 100 % | `{percent, positionSeconds?, durationSeconds?}` |
| `EXERCISE_SUBMITTED` | an exercise answered | `{exerciseId, correct, score?, attempts?}` |
| `REVIEW_PASSED` / `REVIEW_FAILED` | a spaced review finished | `{correct, total, scoreBefore?, scoreAfter?}` |
| `NOTE_TAKEN` | a note written or edited (at most once a minute per concept) | `{action: created\|edited, length}` |
| `SESSION_FOCUS_TICK` | lesson playback time while the page is visible **and** focused; partial intervals are flushed on pause, end, or loss of focus | `{seconds: 1..300}` (no concept needed) |

A jump from 0 to 80 % (a seek) is **one** `VIDEO_MILESTONE` (75), the highest crossed, so a seek bar does not inflate the history.

## API (the signed-in user; nothing takes a user or device from the request)

- `POST /api/events/batch` `[{id?, eventType, conceptId?, occurredAt, payload}]` or `{events:[...]}`: at most 200 events, 4 KB each.
  One transaction (READ COMMITTED, deadlocks and double-arrivals retried). Answers every event: `ACCEPTED`, `DUPLICATE` (already stored)
  or `REJECTED` + the reason; a bad event never fails the others. `occurredAt` may be up to 90 days old (offline devices) and not in the future.
  Without an `id` one is derived from the content, so even an id-less retry is idempotent. 400 if it is not a list, 413 over 200 events.
- `GET /api/events/summary?since=ISO&until=ISO` (default: today, UTC; at most 366 days): `totalEvents`, `focusSeconds`/`focusMinutes`,
  `byType`, `conceptsTouched`, the 20 busiest `concepts`, `lastEventAt`.
- `GET /api/events/focus-total`: all-time `focusSeconds` for the signed-in user, used by `/analytics`.
- No endpoint updates or deletes an event, and no statement in the code does (a harness scenario reads the sources to prove it).
- `/api/platform/health` (ADMIN) gains `learningEvents`: `lastMinute`, `last5Minutes`, `lastReceivedAt` and, since the bridge started,
  `batches`, `accepted`, `duplicates`, `rejected`.

## Browser (`persistence/learningEventDispatcher.ts`)

- `recordLearningEvent()` writes to the queue at once; `flush` sends batches of 100 in order. A failure (bridge unreachable, 5xx, 401...) leaves
  **everything** in the queue and retries after 15 s, 30 s, 60 s, up to 2 minutes; `online`, a hidden page and leaving a lesson flush at once.
- The queue is a **personal** key: when somebody else signs in it is set aside with its owner and comes back to them, so one person's events are never
  sent under another's session. Sign-out first gives the queue a moment (1.5 s) to flush.
- A batch the bridge calls malformed (400/413) is dropped so it cannot block the queue; an event it `REJECTED` is forgotten and counted.
  Over 5,000 waiting events the oldest focus ticks go first, then the oldest of the rest.
- Focus accrues only while a lesson video is playing and the page is visible and focused. Local storage mode (no bridge): nothing is recorded.

## Proof

`npm run harness:events` (23 scenarios: schema, ingest of every type, validation per case, limits, idempotency, 8 identical batches at once, 12 users at once,
isolation, summary, append-only, platform health, migration re-run, and on two simulated devices: automatic events, offline then back, bridge killed,
a lost answer, refresh, two users on one browser, the summary). `npm run test:contract` (dispatcher: queue, order, in-flight events, offline, backoff,
lost answer, rejected, malformed, batches, cap, concurrent flush, unreadable storage, checkpoints; and the ownership of the queue).
