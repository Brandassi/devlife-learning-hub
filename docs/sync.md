# Sync model v3 (Sprint 24)

How several devices of one user stay in step. The design and the reasons are in
[sprint-23-architecture.md](./sprint-23-architecture.md); this is what is built and how to use it.

```
Device A ──push ops──►  /api/sync/push  ──┐                         ┌──► feed (sync_changes)  ──► every other device
Device B ──heartbeat─►  /api/sync/heartbeat   per-user lock, one transaction:  versioned records (sync_records)
Device C ──changes───►  /api/sync/changes ──┘   merge rules → record + change + learner tables
```

## What is synchronized: logical records

The unit is a **record**, addressed by `(section, key)`, not a whole snapshot:

| section | one record is | key |
|---|---|---|
| `progress` | one lesson's progress (`@last`: the lesson to resume) | concept id |
| `timeline` | the dates of one lesson | concept id |
| `reviews` | schedule + history of one concept | concept id |
| `practice` | the latest attempt of one exercise | exercise id |
| `notes` | one lesson's note (a text) | concept id |
| `mastery` | derived data; the last writer wins and it is never adopted by a browser | concept id |

XP is not a supported sync section. Legacy XP rows are excluded from snapshots, feeds, and conflict responses.

Two devices that change **different records never meet**: each sends its own and receives the other's. The server
only has to decide when two devices change **the same record from the same version**, and only then a conflict exists.

## Tables (migration 3, additive and idempotent)

| table | role |
|---|---|
| `sync_cursors` | one row per user: `head_seq` (last sequence number handed out), `min_seq` (the floor of the feed), `epoch`, `backfilled`. Locked (`FOR UPDATE`) by every write, so sequence numbers are in order and without gaps. |
| `sync_records` | the current, versioned value of every record. A deletion keeps its row (`deleted = 1`). |
| `sync_changes` | the feed: `(user_id, seq)` → section, key, `UPSERT`/`DELETE`, version, device, payload. |
| `sync_ops` | every operation id ever applied: sending the same one again returns the stored outcome (`DUPLICATE`). |
| `device_sync_state` | per device: `last_seq_applied` (watermark), heartbeat / pull / push / active times, queue depth, state, app version, last error. Foreign key `(owner_user_id, device_id)` → `devices`, so it can only belong to the device's owner. |
| `conflict_records` | (extended) section, key, rule, base and server version, both values, resolution. |

Every table has `user_id NOT NULL` with a foreign key to `users`. The learner tables (`progress`, `notes`, …) stay
as the readable copy the rest of the platform uses: they are rewritten from the records **in the same
transaction**, so the two can never disagree. A database from Sprint 22 is upgraded by `npm run devlife:migrate`
(Preflight asks for it); existing rows become records of version 1 and no row is changed or deleted.

## API

All as the signed-in user; the device is the one the session was opened from. Nothing takes a user id from a request.

| | |
|---|---|
| `POST /api/sync/heartbeat` `{watermark, queueDepth, state, appVersion, lastError}` | the device is alive. Returns `headSeq`, `epoch`, `behind`, `pendingConflicts`, `devices[]`. **This is how a device learns that something waits for it.** |
| `GET /api/sync/snapshot` | every live record with its version, and the position (`watermark`) they are valid at |
| `GET /api/sync/changes?since=N&epoch=E&limit=L` | the feed after `N`, `hasMore`, the `watermark` to continue from. `resyncRequired` when `N` is below the floor, above the head, or the epoch differs |
| `POST /api/sync/push` `{since, epoch, ops:[{opId, section, key, kind, baseVersion, value}]}` | applies the batch in one transaction; answers every operation and returns what the device was missing (a push is also a pull) |
| `GET /api/sync/conflicts?state=DETECTED` · `POST /api/sync/conflicts/{id}/resolve` `{choice: local\|remote\|custom, value}` | the conflicts that wait for a person, and settling one (a normal change every device receives) |

Operation outcome: `APPLIED` · `MERGED` (the server kept something other than what was sent: `value` is what to
adopt) · `CONFLICT` (a note: the server kept its text and both are saved) · `NOOP` · `DUPLICATE` · `REJECTED`
(invalid; the rest of the batch is applied).

The old section API (`GET|PUT /api/progress`, `/api/snapshot`, …) keeps working **on top of the records**: a save
never erases what it does not mention (that was what made two stale devices lose each other's work), a client that
does not know versions overwriting what the same device wrote last is not a conflict, and an administrator's
explicit restore (`X-DevLife-Sync-Intent: manual`) replaces the section exactly.

## Rules when two devices change the same record

| section | rule | conflict row |
|---|---|---|
| progress | highest progress wins: `watchedPercent`, then status (`COMPLETED` > `REVIEW_NEEDED` > `IN_PROGRESS` > `NOT_STARTED`) | `RESOLVED` / `AUTO`, both values kept |
| timeline | append-only: the earliest date of each event | none |
| reviews | newest review wins; the history is the union | `RESOLVED` / `AUTO` |
| practice | newest attempt wins, `attempts` is the larger | `RESOLVED` / `AUTO` |
| notes | **manual**: the server keeps its text; both texts are in a `DETECTED` conflict (one per record, never one per attempt) | `DETECTED` until resolved |

## The browser's engine (`frontend/src/persistence/syncEngine.ts`)

It keeps, per record, the **version and fingerprint last agreed with the server** (the baseline) and the
**watermark** (how far the feed was read), in `devlife.sync.v3` (owner-scoped like every personal key).

- what changed here = records whose fingerprint differs from the baseline → operations, sent from the version this browser knew;
- what changed there = the feed after the watermark → applied in place (the app's stores are told to read the storage again: **no reload**);
- a record edited here **and** elsewhere is not overwritten: it goes out from its old version and the server merges; the answer says what to keep;
- what the learner does while the network answers is never overwritten (storage is read again before applying);
- the app's own baseline (lessons seeded as completed in a fresh browser, with no position and no dates) never travels as a change;
- the same change retried keeps the same `opId`;
- a note in conflict is held: not sent again, not replaced by the text that won, replaced by the person's decision.

Heartbeat every 15 s (`VITE_SYNC_HEARTBEAT_MS`), 60 s while the tab is hidden, and on focus and when the network
returns; a local change is sent within ~4 s. `VITE_SYNC_ENGINE=v1` brings the old whole-snapshot reconcile back.
There is **no UI for conflicts yet** (a later slice); until then a note in conflict stays as written on each device
and both texts are kept in `conflict_records`.

## Proof: the harness

```
npm run harness            # everything (≈ 14 min): baseline 15, protocol 24, conflicts 17, events 23, multidevice 13 (92)
npm run harness:protocol   # the protocol alone (≈ 40 s)
```

It starts its own MySQL (3399) and bridge (8795) and never touches 3306/8787/5173. The four scenarios that were
`TODO` before Sprint 24 (B already running receives A without reload; two devices studying different lessons
converge; two stale devices keep both changes; `/api/sync/*` operational) are now `PASS`. Frontend:
`npm run test:contract` (engine decisions with a scripted server).

## Found on the way

- **Request bodies could be swapped between concurrent requests** (a Sprint 22.3 regression): the pre-read body was kept in `exchange.setAttribute`, which the JDK stores on the `HttpContext` shared by every request. Now kept per request. Covered by a baseline scenario (12 users logging in and saving at once).
- Two users saving at the same moment could deadlock under REPEATABLE READ (gap locks); sync transactions run READ COMMITTED and a deadlock is retried.

## Conflict Center and diagnostics (Sprint 25)

### API additions

| | |
|---|---|
| `POST /api/sync/conflicts/{id}/resolve` | now answers `{conflictId, section, key, status, version, value, headSeq}`: `value` is what the record is now, so the device that decided applies it at once. A `custom` choice needs non-blank text (an empty answer would erase the note: 400). An unknown or already-settled id is 404, and another user's conflict is 404 too. |
| `GET /api/sync/diagnostics` | this user's `headSeq`, `minSeq`, `epoch`, records, changes, open/resolved conflicts, `devicesCount`, the current device's `lastHeartbeatAt`, and per device: `watermark`, `lag`, `queueDepth`, `state`, heartbeat/pull/push/active times, app version, last error |
| `GET /api/sync/history?device=&limit=` | newest first: the bridge's push/pull trail plus `conflict-detected` and `conflict-resolved` (with how) |
| `GET /api/platform/health` (ADMIN) | gains a `syncModel` block (`openConflicts`, `maxLag`, `changes`). The existing `"sync": "UP"` component status is untouched; `/api/health` is unchanged. |

A conflict that waits for a person **follows the server's text**: if the note changes again before the decision, the
conflict's `remote_value` is refreshed, so "adopt the other" can never bring an older text back over a newer one.

### Which side is "mine"

The server names the sides by who lost the race: `local_value` is the text of the device that lost (`device_id`),
`remote_value` the text the server holds. From the other device the sides are swapped. `viewOf` (`platform/sync/noteConflicts.ts`)
maps what the person presses to what the server expects (so "Manter a minha" on the device whose text is on the server
sends `remote`, never erasing the person's own writing), and is covered by tests and by a harness scenario.

### Browser

- **Indicator**: a quiet "Conflitos · n" line in the sidebar, only while a note waits. A toast tells everybody (students too) once when a note is edited on two devices.
- **Drawer** (`components/conflicts`): list of notes (lesson title, device, how long ago) → inspector with both versions side by side, what only one side has marked softly (a fill plus an underline style, never colour alone), and three actions: *Manter a minha*, *Adotar a outra*, *Mesclar* (an editor that starts with the other text and the lines only you wrote). Escape goes back / closes, focus is trapped and restored.
- **Engine** (`syncEngine.ts`): a held conflict is **never replaced by the feed**, not even by the text that won. `resolveHeld` applies the agreed text at once (the stores read the storage again: no reload), releases the record and sets the baseline so it is not sent again; if the browser's text was edited meanwhile and is none of the two shown, it is **not overwritten**, only released. `releaseResolved` adopts, on a device that was holding, a decision made on another device (checked at every heartbeat while something is held). `forceResync` makes the next cycle a snapshot **merge**.
- **/sync (administrators)**: "Sincronização entre dispositivos": state (Em dia / Pendente / Offline / Conflito), this device's watermark against the server's head, epoch, send queue, devices (watermark, lag, queue, state, last contact, last error), the server's history, and **Forçar sincronização completa** (reads everything again, brings what is missing, sends what exists only here, replaces nothing).

### Proof

`npm run harness:conflicts` (≈ 4 min): 11 protocol scenarios (detection, `DETECTED` listing, resolve local / remote / custom, validation, ownership, student permission, refresh of a stale conflict, deletion vs edit, diagnostics, history, platform health) and 6 end-to-end ones with the real engine on two simulated devices: conflict between A and B → listed by `GET /api/sync/conflicts?state=DETECTED` → resolved with a merged text → both converge, `RESOLVED`, no reload; resolved from the other device; "keep mine" mapping; editing again while a conflict waits (still one conflict); resolving after a bridge restart; forced full synchronization. Frontend: `npm run test:contract` (diff, side mapping, `resolveHeld`, `releaseResolved`, `forceResync`).

## Not built yet

Compaction of `sync_changes`/`sync_ops`, a progress reset marker, SSE, a student-facing view of the device diagnostics
(the diagnostics endpoint is open to the user; only the `/sync` page is administrator-only today).
