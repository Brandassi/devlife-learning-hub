# Sprint 23: True Multi-Device Synchronization: Architecture (for review)

Status: **approved** (section 9 recommendations). Implementation is in progress, slice by slice (section 10).

Goal: one user on several devices at once; progress, notes, timeline and review data converge on every device, without a sync button and without losing data.

---

## 1. Phase 1: audit of the current state

What exists and what it can and cannot do today (read from the code, not assumed).

| Area | Where | Finding |
|---|---|---|
| Client engine | `frontend/src/persistence/syncService.ts` | Compares a **whole-snapshot fingerprint** of each side with the fingerprint saved at the last sync (`devlife.sync.v1`). Only one side changed → the other follows; both changed → one **global** conflict, the whole sync stops until the learner picks "keep local" or "keep remote". |
| Remote changes while running | `tick()` → `run(false, "auto")` | `tick` only reacts to **local** changes, and `allowPull=false`: a change made on another device is **never pulled while the app is open** (only at startup, or by the manual button followed by a page reload). **This is the main reason Device A cannot see Device B today.** |
| Writes to MySQL | `MySqlStorageProvider.write*` | Every save is `DELETE FROM <table> WHERE user_id=?` followed by re-insert of the whole section: **last writer wins, silently**. Two devices pushing near each other lose data. A deletion cannot be told apart from "this device never had it". |
| Versioning | `schema.sql` | No `version` / `updated_at` / `updated_by` on `progress`, `notes`, `review_schedule`, `exercise_attempts`, `xp_history`. `timeline_events` has `occurred_at` and a unique `(user_id, concept_id, event_type)`. Nothing says which write is newer. |
| Device Registry | `devices`, `AuthStore.registerDevice`, `AuthStore.touchSession` | A device row is created at login/register from `X-DevLife-Device`. `last_seen_at` moves only when a **session** is touched. No heartbeat, no state, no watermark, no "last active". Primary key `(owner_user_id, id)` already prevents a device from belonging to two users. |
| Conflict infrastructure | `conflict_records`, `OwnershipStore.openConflict` | Table has only `(id, user_id, device_id, state, created_at)`. **Nothing writes or reads it.** No record key, no values, no rule, no resolution data. |
| Sync history | `sync_events` + `platform/sync/syncHistory.ts` | Server writes one row per section call (`pull`/`push`, section, records, status). The browser keeps its own local history (never synced). There is no per-device timeline across devices. |
| Ownership | `localOwnership.ts`, `user_id` on 8 tables, FKs | Solid and must not change: all sync state has to live under the same owner scoping (browser stash by owner; server statements scoped by the session's user id, never by the request body). |
| Bridge | `StorageApiServer` | Section endpoints `GET/PUT /api/<section>`; `X-DevLife-Device`, `X-DevLife-Sync-Intent` headers; body limits and database slots from Sprint 22.3. A sync batch endpoint must fit inside those limits. |
| Local stores | `progressService`, `reviewService`, `xpService`, `practiceService`, `conceptNotesService` | Synchronous, work on `localStorage` keys (`devlife.progress.v2`, `devlife.review.v1`, `devlife.xp.v1`, `devlife.practice.v1`, one key per note). Progress/review/xp/practice already re-read themselves on a `storage` event; `conceptNotesService` also registers a `storage` listener (its handling is to be confirmed in S5). `progressService` already stores `updatedAt` locally. |

Conclusion: the current design is a **two-party snapshot reconciler** (browser vs MySQL). Multi-device needs **per-record versions, a server-side change feed and idempotent operations**. Patching the snapshot approach cannot give "no data loss".

---

## 2. Architecture

### 2.1 Principles

1. **MySQL stays the source of truth.** The existing tables remain the materialised current state; the app and backups keep working.
2. **Operations, not snapshots.** A device sends *what changed* (per record, with the version it was based on); the server decides and returns what it decided.
3. **Per-user monotonic sequence (watermark).** Every accepted change gets the next `seq` of that user. A device only asks "give me everything after seq N".
4. **Deterministic merge on the server.** Both devices converge because the *server* applies the section rules, not each client.
5. **Idempotent everything.** Each operation carries an `opId`; replaying a batch after a network failure changes nothing.
6. **Never destructive.** A losing value is kept (in `conflict_records` or the change log); nothing is deleted without a tombstone.
7. **Ownership first.** The user comes from the session; the device from the header and must belong to that user (existing FK). All new tables carry `user_id` with a foreign key.
8. **Non-blocking conflicts.** Today one conflict stops all sync. In v2 only the conflicting *note* waits for the learner; everything else keeps flowing.

### 2.2 Components

```
Browser (each device)                              Bridge (Java)                           MySQL
─────────────────────                              ─────────────                           ─────
 stores (localStorage)                              SyncApi  (/api/sync/*)                  state tables (+version)
   ▲        │                                          │                                    sync_cursors
   │ apply  │ capture (diff vs baseline)               ▼                                    sync_changes   (feed)
   │        ▼                                       SyncService ── MergeRules ──►           sync_ops       (idempotency)
 SyncEngine v2 ── outbox (persisted) ──► transport ──► per-user lock, one transaction       device_sync_state
   │  scheduler: heartbeat / focus / online          │                                      conflict_records (extended)
   │  tab leader (Web Locks)                         ▼                                      sync_events (extended)
   └── conflict store (notes) ◄───────────────── DeviceService (heartbeat, last active)
```

- **SyncEngine v2 (frontend)** replaces the reconcile loop inside `syncService.ts` but keeps its public API (`getSyncStatus`, `subscribeToSync`, `startPersistence`, `syncNow`, ...), so the Sync page, toasts, health card and the Sprint 22.2 diagnostics keep working.
- **Change capture without touching the five stores:** the engine keeps a *baseline* (the last state known to be on the server, plus each record's version) and, on its existing 4 s local check, diffs the current local snapshot against it (`snapshotDiff.ts` already exists) to produce operations.
- **SyncService (bridge)** applies a batch in **one transaction** under a per-user row lock, so seq numbers are gapless and a reader can never miss a lower seq committed later (an `AUTO_INCREMENT` feed has that race).
- **MergeRules** is a pure class per section (unit-testable without a database).

### 2.3 Device model (Phase 2)

| Concept | Design |
|---|---|
| **Device identity** | Keep `devices (owner_user_id, id)` and the id kept by the browser registry (`devlife.devices.v1`, `deviceStore.ts`), generated once per installation. Add `app_version`. A cleared storage = a new device (documented; old one shows as inactive and can be revoked). |
| **Registration** | Already done at login/register. Add `PUT /api/sync/device` (rename, app version) and make heartbeat register lazily if the row is missing (e.g. session from before Sprint 22). |
| **Heartbeat** | `POST /api/sync/heartbeat` every **15 s** while the tab is visible (60 s hidden), plus on focus/online. It carries `watermark`, `queueDepth`, `state`; it returns `headSeq`, `serverTime`, `pendingConflicts`, the user's other devices. **It doubles as the change notification**: `headSeq > watermark` → pull now. |
| **Device state** | `device_sync_state`: `last_seq_applied`, `last_pull_at`, `last_push_at`, `last_heartbeat_at`, `queue_depth`, `last_error`, `last_error_at`, `app_version`. Derived status: ACTIVE ≤ 5 min, IDLE ≤ 24 h, INACTIVE (same thresholds the client registry already uses). |
| **Last active device** | `last_active_at` moves only when a device **pushes real changes** (a heartbeat alone does not count). The device with the greatest value is "last active". |
| **Watermarks** | Per user: `sync_cursors.head_seq` (server). Per device: `last_seq_applied` (stored server-side for diagnostics and client-side as the source for the next pull). Lag = `head_seq - last_seq_applied`. |
| **Incremental sync** | `GET /api/sync/changes?since=N&limit=500`; `resyncRequired` when `N < min_seq` (compacted) or the epoch differs (server data was restored). A full pull is `GET /api/sync/snapshot`. |

### 2.4 Sync engine (Phase 3)

**Operation** (client → server):

```json
{ "opId": "uuid", "section": "progress", "key": "concept-id", "kind": "UPSERT|DELETE|APPEND",
  "baseVersion": 3, "value": { }, "deviceTime": "ISO" }
```

**Result** (server → client), per op: `APPLIED` (new version), `MERGED` (server rule combined it with a newer remote value; returns the merged value), `CONFLICT` (manual; note kept pending), `DUPLICATE` (opId already applied), `REJECTED` (validation; never retried).

| Capability | Behaviour |
|---|---|
| **Push** | Outbox batches (≤ 200 ops, ≤ 512 KB) → `POST /api/sync/push`. The response already includes the changes the device was missing, so a push is also a pull (one round trip). |
| **Pull** | Triggered by heartbeat `headSeq`, startup, focus, `online`, and after every push. Applies in seq order; writes the store's localStorage key and dispatches a `storage` event so the open UI updates **without reload** (today a pull requires `window.location.reload()`). |
| **Version tracking** | Per record `version` (server) and the baseline version (client). `baseVersion` is what makes concurrent edits detectable. |
| **Sync queue** | Persistent outbox (`devlife.sync.outbox.v2`, **inside the owner's stash scope** so ownership isolation is unchanged); coalesces repeated edits of the same record. |
| **Retry** | Exponential backoff with jitter (4 s → 60 s, existing constants), reset on success; honours `Retry-After` from 503. `REJECTED` ops are dropped into diagnostics, not retried. |
| **Offline recovery** | `navigator.onLine`, the Sprint 21.5 health poller and failed heartbeats mark the engine `offline`; the app keeps working on localStorage; the outbox flushes on reconnect. |
| **Multiple tabs** | One tab per browser profile syncs (Web Locks leader election, `BroadcastChannel` to share status); the others only read localStorage, which the `storage` event already keeps fresh. |
| **Rollout switch** | `sync.engine = v1 | v2` (config + frontend env). v1 remains until the audit passes. |

### 2.5 Conflict detection and resolution (Phases 4 and 5)

A conflict exists when an op's `baseVersion` is **older than the server's version** of that record (two devices edited from the same base). Resolution is by section, **on the server**:

| Section | Rule (as requested) | Precise definition | Recorded in `conflict_records` |
|---|---|---|---|
| **Timeline** | Append-only | Set union on `(concept, event_type)`; first `occurred_at` kept; never conflicts, never deletes. | no |
| **Progress** | Highest progress wins | Per concept, field-wise: `watchedPercent` max; `status` by rank (`COMPLETED` > `REVIEW_NEEDED` > `IN_PROGRESS` > `NOT_STARTED`); `currentTime`/`duration` from the record that won `watchedPercent`. `lastConceptId` = most recent write. | `AUTO_RESOLVED`, only when values differed |
| **Review** | Newest review wins | `review_schedule`: row with the greatest `last_reviewed_at`. `review_history`: union, de-duplicated by `(concept, reviewed_at)`. Counters are **recomputed from the merged history** so they never drift. | `AUTO_RESOLVED` |
| **Notes** | Manual | The server keeps the current value and stores **both** versions plus the base version in the conflict; the note is shown as pending on every device until resolved. Auto-resolved only if one side equals the base (no real conflict) or both texts are identical. | `PENDING_MANUAL` → `RESOLVED` / `DISMISSED` |
| Practice, XP, mastery (*not specified*) | Proposed | XP: award once per exercise (first award wins, union). Practice: newest `last_attempt_at` wins, `attempts` = max. Mastery: **derived**; recomputed on the client, not merged. | `AUTO_RESOLVED` |

Manual resolution UI (notes): *keep mine / keep theirs / edit and save*; the choice is a normal write with a new version, so every device converges, and the conflict row records who resolved it and how. Dismissing keeps the server value and the losing text stays readable in the history.

### 2.6 Recovery (Phase 6)

| Event | What happens | Why nothing is lost |
|---|---|---|
| Network interruption | Engine → `offline`; edits go to localStorage and the outbox; backoff retries; flush on `online`/heartbeat success. | Outbox is persisted; ops are idempotent. |
| Bridge restart / watchdog restart (Sprint 22.3) | Heartbeat fails → `offline`; on return compare `epoch` and `headSeq`; continue from the stored watermark. | Watermark and outbox survive; server state is in MySQL. |
| Browser refresh | Baseline, versions, watermark, outbox are read back from localStorage; the engine resumes. | All persisted. |
| Login / logout | Sync state is **per owner** (same stash mechanism as Sprint 22). Logout tries one final flush, then stashes. Login as another user starts that user's state. Session expiry only pauses sync; it never forces logout (Sprint 21.5 rule). | No cross-user mixing; outbox waits in the owner's stash. |
| Temporary MySQL outage | `SyncService` runs one transaction per batch: it commits fully or not at all and answers `503 DATABASE_UNAVAILABLE`; the client treats it like offline; HikariCP/RuntimeMonitor reconnect (Sprint 21.5). | Atomic batches + `opId` replay. |
| Server data restored from backup (head_seq went back) | `epoch` changes → client does a full pull, then **re-pushes every local record newer than the server's** as ops. | Local-only data is never discarded. |
| Change log compaction | Entries older than 90 days and acknowledged by all devices are removed; `min_seq` rises; a device behind it gets `resyncRequired` → snapshot + merge. | Snapshot carries state and versions. |

### 2.7 Observability (Phase 7)

- **Sync diagnostics** (`GET /api/sync/diagnostics`, user's own): head seq, each device's watermark and lag, queue depth, last push/pull, last error.
- **Device diagnostics:** extend the Devices page: status, last heartbeat, last active, lag, app version.
- **Conflict diagnostics:** list with section, record, rule, both values (notes), devices, state, resolver; counters in platform health.
- **Sync History timeline:** `GET /api/sync/history` from `sync_events` (now one row per batch, with device, direction, ops, conflicts, seq range, duration) merged with the local history; filterable by device.
- **Runtime:** new `runtime.log` events (`sync-batch`, `sync-conflict`, `sync-resync`), `/api/platform/health` gains `syncLag` and `openConflicts`; the admin Runtime card shows them; `devlife:doctor` keeps its meaning (bridge state) and may show sync head for the owner of the stack.

---

## 3. Database changes

All additive and idempotent, as migration **version 3** in `schema_migrations`, run by the existing `OwnershipMigration` path (so `npm run devlife` and `devlife:migrate` install it, and running it twice is a no-op). No column is dropped; no row is deleted.

```sql
-- per-record versioning on the state tables (progress, notes, review_schedule, exercise_attempts, xp_history, mastery)
ALTER TABLE progress ADD COLUMN version BIGINT NOT NULL DEFAULT 1,
                     ADD COLUMN updated_at DATETIME(3) NULL,
                     ADD COLUMN updated_by_device VARCHAR(64) NULL;
ALTER TABLE notes    ADD COLUMN version ..., updated_at ..., updated_by_device ..., ADD COLUMN deleted_at DATETIME(3) NULL;  -- tombstone
-- timeline_events and review_history are append-only: only updated_by_device / created_at-style provenance

CREATE TABLE sync_cursors (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  head_seq BIGINT NOT NULL DEFAULT 0,           -- last assigned seq (updated under the row lock)
  min_seq  BIGINT NOT NULL DEFAULT 0,           -- compaction floor
  epoch    INT    NOT NULL DEFAULT 1,           -- bumped when state is restored/reset
  FOREIGN KEY (user_id) REFERENCES users (id));

CREATE TABLE sync_changes (                     -- the change feed
  user_id CHAR(36) NOT NULL, seq BIGINT NOT NULL,
  section VARCHAR(20) NOT NULL, record_key VARCHAR(190) NOT NULL,
  kind VARCHAR(10) NOT NULL,                    -- UPSERT | DELETE | APPEND
  version BIGINT NOT NULL, device_id VARCHAR(64) NULL, op_id CHAR(36) NOT NULL,
  payload JSON NULL, created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, seq), KEY ix_changes_record (user_id, section, record_key),
  FOREIGN KEY (user_id) REFERENCES users (id));

CREATE TABLE sync_ops (                         -- idempotency; purged after 30 days
  user_id CHAR(36) NOT NULL, op_id CHAR(36) NOT NULL, status VARCHAR(10) NOT NULL,
  seq BIGINT NULL, applied_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, op_id), FOREIGN KEY (user_id) REFERENCES users (id));

CREATE TABLE device_sync_state (
  owner_user_id CHAR(36) NOT NULL, device_id VARCHAR(64) NOT NULL,
  last_seq_applied BIGINT NOT NULL DEFAULT 0,
  last_heartbeat_at DATETIME(3) NULL, last_pull_at DATETIME(3) NULL, last_push_at DATETIME(3) NULL,
  last_active_at DATETIME(3) NULL, queue_depth INT NOT NULL DEFAULT 0, app_version VARCHAR(20) NULL,
  last_error VARCHAR(190) NULL, last_error_at DATETIME(3) NULL,
  PRIMARY KEY (owner_user_id, device_id),
  FOREIGN KEY (owner_user_id, device_id) REFERENCES devices (owner_user_id, id));

-- conflict_records: nothing writes it today, so it can be extended safely
ALTER TABLE conflict_records
  ADD COLUMN section VARCHAR(20), ADD COLUMN record_key VARCHAR(190), ADD COLUMN rule VARCHAR(20),
  ADD COLUMN base_version BIGINT, ADD COLUMN local_device_id VARCHAR(64), ADD COLUMN remote_device_id VARCHAR(64),
  ADD COLUMN local_value JSON, ADD COLUMN remote_value JSON, ADD COLUMN resolved_value JSON,
  ADD COLUMN resolution VARCHAR(12), ADD COLUMN resolved_by_device VARCHAR(64), ADD COLUMN resolved_at DATETIME(3),
  -- state CHECK widened: DETECTED, PENDING_MANUAL, AUTO_RESOLVED, RESOLVED, DISMISSED
  ADD KEY ix_conflicts_record (user_id, section, record_key);

ALTER TABLE sync_events ADD COLUMN batch_id CHAR(36), ADD COLUMN seq_from BIGINT, ADD COLUMN seq_to BIGINT,
  ADD COLUMN conflicts INT NOT NULL DEFAULT 0, ADD COLUMN duration_ms INT;
```

**Backfill:** existing rows get `version = 1`; one `sync_cursors` row per user with `head_seq = 0` and `epoch = 1`. Clients without a watermark do a **snapshot pull**, then go incremental. The existing data is the baseline; nothing needs replaying.

**Ownership constraints:** `user_id` stays `NOT NULL` + FK on every state table; the new tables follow the same rule; `device_sync_state` uses the composite FK to `devices`, so a device row can only ever belong to its owner. `sync_changes.device_id` is a plain value (like `sync_events`) so history outlives a revoked device. The audit from Sprint 22.1 (`user_id` enforced everywhere) is re-run after the migration.

**Cost:** the change feed grows with edits; progress writes are coalesced client-side (video position is sent at most every 15 s and on pause/exit), and compaction removes acknowledged history after 90 days.

---

## 4. API changes

All under the session; user from the token, device from `X-DevLife-Device`; unauthenticated → 401; every query filtered by the session's user id.

| Method & path | Purpose |
|---|---|
| `POST /api/sync/heartbeat` | Device alive + `{watermark, queueDepth, state, appVersion}` → `{headSeq, epoch, serverTime, pendingConflicts, devices[]}` |
| `GET /api/sync/snapshot` | Full state **with versions** + `headSeq`, `epoch` (first sync, resync) |
| `GET /api/sync/changes?since=&limit=` | Incremental feed; `resyncRequired` when behind `min_seq` / wrong epoch |
| `POST /api/sync/push` | Batch of ops → per-op results + the changes the device was missing |
| `GET /api/sync/conflicts?state=` · `POST /api/sync/conflicts/{id}/resolve` | Manual resolution `{choice: local|remote|custom, value}` |
| `GET /api/sync/diagnostics` · `GET /api/sync/history?device=&limit=` | Observability for the user |
| `PUT /api/sync/device` | Rename / app version |
| `GET /api/platform/sync` (ADMIN) | Lag, conflicts and devices across users; also feeds `/api/platform/health` (`syncLag`, `openConflicts`) |

Unchanged: `/api/health` (contract from Sprint 22.2 stays), auth endpoints, ownership endpoints, `GET /api/<section>` (backups, Sprint 19–21 compatibility).
**Changed:** automatic `PUT /api/<section>` (whole-section replace) is **rejected** (409 `USE_SYNC_API`) when sent without `X-DevLife-Sync-Intent: manual`; with it, it is only for explicit restore and is translated into ops (including tombstones) so it also reaches other devices. Limits: the sync endpoints get their own body cap (1 MB), count against the existing database-slot limit, and `/api/health` still never waits.

Error contract (extends the current one): `DATABASE_UNAVAILABLE` (503, retryable), `RESYNC_REQUIRED` (409), `BATCH_TOO_LARGE` (413), `DEVICE_NOT_OWNED` (403).

---

## 5. Frontend changes

| Area | Change |
|---|---|
| `persistence/syncService.ts` | Keeps its public API; internals move to `platform/sync/engine/` (`capture.ts`, `outbox.ts`, `transport.ts`, `applyRemote.ts`, `scheduler.ts`, `leader.ts`, `conflicts.ts`). v1 stays behind the `sync.engine` switch until the audit passes. |
| Applying remote data | Writes the store keys and dispatches `storage` events; the notes listener is checked in S5. A note being edited when a remote change for it arrives becomes a **conflict**, never an overwrite of unsaved typing. |
| `SyncState` | Adds `resyncing`; `conflict` no longer blocks sync (only lists the pending notes). The login/health card text from Sprint 22.2 (*Platform Healthy / Synchronization Up To Date*) keeps working. |
| Auto-sync | Heartbeat every 15 s visible / 60 s hidden, plus focus, `online`, `visibilitychange`. Manual "Sync now" stays only as a diagnostic action. |
| Persistence keys | `devlife.sync.v2` (baseline, versions, watermark, epoch) and the outbox live under the owner's stash scope; `migrateStorage()` (Sprint 22.2) upgrades v1 meta: first v2 start = snapshot pull + merge, no manual clearing. |
| Pages | **Sync**: conflict list with side-by-side resolution; history timeline (server + local). **Devices**: status, last heartbeat, **last active device**, lag, app version. **Ownership/Platform (admin)**: sync lag and open conflicts in the Runtime Status Card. Responsive audit (1440 → 320) repeated. |
| Toasts | *Synchronized from <device>* (quiet), *Conflict in a note*, *Back online, synchronizing*. |
| Diagnostics | `window.devlifeDiagnostics()` (Sprint 22.2) gains engine, watermark, queue depth, epoch, leader tab. |

---

## 6. Sync flows

**6.1 Device A study → Device B receives → B studies → A receives**

```
 Device A                      Bridge / MySQL                         Device B
    │ study: progress changes        │                                    │
    │ capture diff → outbox          │                                    │
    │── push {ops, base v3} ────────►│ lock user; apply; seq 41; v4        │
    │◄─ {APPLIED, headSeq 41} ───────│                                    │
    │                                │◄──── heartbeat {watermark 40} ─────│  (≤ 15 s)
    │                                │───── {headSeq 41} ────────────────►│
    │                                │◄──── GET changes?since=40 ─────────│
    │                                │───── [seq 41 progress v4] ────────►│ apply → store → UI updates
    │                                │◄──── push {ops, base v4} ──────────│ B studies more
    │◄─ heartbeat {headSeq 42} ──────│  seq 42, v5                         │
    │── GET changes?since=41 ───────►│                                    │
    │◄─ [seq 42] ────────────────────│                                    │
    ▼ both at seq 42 / same state                                         ▼
```

**6.2 Concurrent edit, same record (progress → merged; note → manual)**

```
 A: progress concept X base v3 → 40%      B: progress concept X base v3 → 70%   (B was offline)
 A pushes first → v4 (40%)
 B pushes base v3 ≠ v4 → rule "highest wins": 70% → v5, result MERGED
   conflict_records: AUTO_RESOLVED (kept both values)
 A pulls seq → 70%. Both converge.

 A: note N base v2 "aaa"                  B: note N base v2 "bbb"
 A pushes → v3.  B pushes base v2 ≠ v3 → rule "manual": server keeps "aaa",
   conflict PENDING_MANUAL {local "bbb", remote "aaa", base v2}
 A and B show "note in conflict"; the user picks keep mine / theirs / edit → write v4 → both converge, conflict RESOLVED
```

**6.3 Offline / outage recovery**

```
 edit ──► localStorage + outbox ──► push fails (network / 503)
        ──► state offline, backoff 4s…60s (+jitter)
 back online / heartbeat succeeds ──► compare epoch/headSeq ──► push outbox (same opIds → idempotent)
        ──► pull since watermark ──► state synced
 epoch changed or behind min_seq ──► snapshot pull ──► re-push local records newer than server ──► synced
```

**6.4 Browser refresh / login / logout**

```
 refresh: load baseline + versions + watermark + outbox ──► heartbeat ──► continue
 logout : final flush (best effort) ──► stash owner state & outbox (Sprint 22 mechanism)
 login  : restore this owner's state ──► snapshot pull if no state ──► incremental
```

---

## 7. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| 1 | Migrating live tables (`ALTER`) | Data loss / long locks | Additive columns only, defaults, idempotent, backup warning (as `devlife:migrate`), tested on a copy with Sprint 22.1 row counts before/after. |
| 2 | **Clock skew** between devices breaks "newest wins" and review times | Wrong winner | Ordering of writes uses **server seq/version**; device times are only domain data (e.g. `lastReviewedAt`), clamped to `serverTime + 5 min`; the heartbeat returns `serverTime` so clients know their offset. |
| 3 | Notes require manual conflict resolution | Conflicts with "no manual intervention" | Inherent to the rule you chose; limited by auto-resolving when one side equals the base or both are identical; conflicts never block other sync. |
| 4 | Progress "highest wins" cannot represent a deliberate **reset** | A reset would be undone by another device | Open question (§9); proposed: reset writes a `reset_epoch` marker per concept that outranks lower values. |
| 5 | Live update of the five synchronous stores | UI inconsistency, overwriting unsaved typing | Apply through the `storage` event path the stores already have; notes: conflict instead of overwrite while editing; contract tests per store. |
| 6 | Multiple tabs syncing at once | Duplicate pushes | Leader election (Web Locks) + idempotent `opId`. |
| 7 | localStorage quota / outbox growth | Sync stalls | Coalescing, size cap with diagnostics, never drop unsent ops silently. |
| 8 | Change-feed growth, `sync_events` volume | Slow queries | Indices above, batch-level events, compaction by `min_seq`, progress throttling. |
| 9 | Interaction with Sprint 22.3 hardening (body limits, 32 DB slots, 30 s deadline, watchdog) | Push rejected or starving health | Dedicated limits, per-batch cap, `/api/health` bypass already exists; watchdog probes unaffected. |
| 10 | Legacy section `PUT` from old clients | Reintroduces last-writer-wins | Reject automatic whole-section PUT; manual restore goes through ops. |
| 11 | Server data restored/reset | Devices diverge | `epoch` + snapshot + re-push of newer local data. |
| 12 | Cross-user corruption | Ownership breach | User only from the session; composite FKs; stash-scoped client state; Sprint 22.1 ownership audit re-run, plus a test where two users share one browser. |
| 13 | REVIEW_NEEDED is layered locally on progress | Derived value synced as data | Sync only stored fields; derived status recomputed (to confirm in S5). |
| 14 | Hard to test two devices | Regressions | Test harness first (S0): two engines against a real bridge on a scratch MySQL, with fault injection (drop, delay, restart). **Done, see section 10.** |
| 15 | **Found in S0:** every fresh device seeds a baseline locally (the 59 lessons marked *estudado* in `concepts.json` become `COMPLETED`, with no dates) | A new device could look like it "changed" 59 records and overwrite or conflict with the server | The engine must tell *seeded* records from *edited* ones: records equal to the seed are never turned into operations, and the first sync of a device is a snapshot pull, not a push. Covered by a harness scenario in S5. |
| 16 | **Found in S0:** v1 reports `synced` while a device is stale | The UI claims "up to date" when it is not | v2 derives the state from `watermark == headSeq` and an empty outbox, never from "no local change". |

---

## 8. Execution plan

Each slice ends with automated tests and the existing checks (`mvn compile`, `tsc -b`, `eslint`, `test:contract`). Sizes: S ≤ 1 day, M ≈ 2 days, L ≈ 3+ days.

| Slice | Content | Size | Depends on | Done when |
|---|---|---|---|---|
| **S0** | Two-device test harness (scratch MySQL, 2 clients, fault injection) + baseline regression of Sprint 22.1 audit. Reproduce today's "B never receives A" as a failing test. | M | — | Harness runs in CI-less local script; known failure demonstrated. |
| **S1** | Migration v3 (columns, tables, backfill, idempotency, schema docs), row-count proof. | M | S0 | Run twice = no-op; counts equal before/after; `user_id` audit passes. |
| **S2** | Server core: `MergeRules` (pure, unit tests per rule), `SyncService` (lock, seq, apply, idempotency, tombstones). | L | S1 | Rule tables pass; concurrent batches never lose or duplicate. |
| **S3** | API (`/api/sync/*`, limits, error contract, legacy PUT policy), audit events, ownership/permission tests. | M | S2 | Every endpoint scoped by session user; other user's data unreachable. |
| **S4** | Devices: heartbeat, `device_sync_state`, last active, status; admin `/api/platform/sync`; platform health fields. | M | S2 | A and B visible with lag/last active. |
| **S5** | Client engine v2 (capture, outbox, transport, apply, scheduler, leader), `sync.engine` switch, v1→v2 storage migration. | L | S3 | Story 6.1 passes in the harness without a button or reload. |
| **S6** | Conflicts: server records, notes manual resolution UI, auto-resolved diagnostics. | M | S5 | 6.2 passes for all four sections. |
| **S7** | Recovery suite: network drop, bridge kill (watchdog/doctor), refresh, login/logout, MySQL outage, epoch/restore. | M | S5 | Each scenario recovers with no manual step and no data loss. |
| **S8** | Observability: diagnostics, history timeline, device page, runtime card, `runtime.log` events. | M | S4, S6 | Screens at 1440/1100/820/560/390/320 without horizontal overflow. |
| **S9** | Real-stack E2E (2 browser profiles), full Sprint 22.1 regression audit, docs (`docs/sync.md`, runtime/ownership updates), v2 becomes default. | M | all | Success criteria below, written audit. |

**Success criteria (from the brief), each mapped to a test:** A updates B (6.1) · B updates A (6.1) · no duplicates (opId replay test, timeline union) · no data loss (concurrency + conflict tests, kept losing values) · no ownership corruption (two-user browser test, FK audit) · no manual intervention except notes in conflict · automatic recovery (S7).

---

## 9. Decisions needed before implementation

1. **Transport:** short polling via heartbeat (15 s latency, simplest, matches the hardened bridge) **or** add SSE for near-instant updates. *Recommendation: heartbeat now; SSE later as a separate, optional sprint.*
2. **Progress reset:** does the product let a learner reset progress? If yes, add the reset marker (risk 4).
3. **Practice / XP / mastery** (not in your rules): accept the proposed rules in §2.5?
4. **`lastConceptId`** ("continue where you left off"): most recent write wins (proposed), not "highest progress".
5. **Scope of notes conflicts:** is blocking nothing but the single note acceptable (proposed), or must notes also auto-merge text (3-way merge)?
6. **Legacy `PUT /api/<section>`:** reject automatic calls (proposed) or keep them working as a deprecated path for one sprint.
7. **Rollout:** keep `sync.engine=v1` available behind a switch until S9 (proposed).

---

## 10. Execution log

### S0: two-device harness and baseline (done)

Nothing in the product was changed. New, outside the app: [harness/](../harness).

```
npm run harness             # everything (≈ 4 min)
npm run harness:baseline    # regression baseline only (≈ 15 s)
node harness/run.mjs multidevice --only "ALREADY RUNNING"
```

- Starts **its own** MySQL (port 3399, data in `/tmp/devlife-harness`) and its own bridge (port 8795) on the same classpath the launcher resolves; stops both at the end. It never uses 3306 / 8787 / 5173 and refuses to start if its ports are taken.
- A **device** is a Node process (`harness/device-child.mjs`) that runs the app's real `syncService`, `progressService`, `conceptNotesService` and `localOwnership` through Vite's SSR loader, on a fake browser (own `localStorage`, timers, `storage`/`visibilitychange` events, `online` switch). Two devices are two processes, like two browsers.
- Fault injection: bridge `SIGKILL` and restart, device restart from its own storage dump, offline switch.
- Result per scenario: `PASS`, `FAIL` (a regression, exit 1), `TODO` (fails today, expected: Sprint 23 builds it) or `TODO-NOW-PASSING` (remove the flag).

**Regression baseline (14/14 pass):** health contract, bootstrap once, registration always STUDENT, login/session, route protection, user isolation, device per owner, composite session→device FK, ADMIN-only platform endpoints, `user_id` NOT NULL + FK on the 8 learning tables, migration idempotency, sync audit (student manual pull refused, admin audited), `conflict_records` unused, fresh account sees nothing.

**Multi-device on today's engine (4 pass, 4 expected failures):**

| Scenario | Today | Evidence |
|---|---|---|
| B **starts after** A studied | PASS | startup pull works |
| Bridge killed while A studies, then restarted | PASS | A goes offline, catches up, B gets it |
| Refresh (restart from own storage) | PASS | no conflict, state kept |
| Second user never receives another user's data | PASS | ownership holds |
| **B already running receives A's progress, no button, no reload** | **FAIL (TODO)** | 30 s later B still lacks it; B's state says `synced`; 0 reloads |
| Both running, **different lessons** studied at once, converge | **FAIL (TODO)** | states `synced` + `conflict`: disjoint edits become a global conflict |
| Two stale devices write different progress | **FAIL (TODO)** | server kept only the second writer's record (last-writer-wins) |
| `/api/sync/*` exists | **FAIL (TODO)** | 404 |

These four are the exact things S2, S3 and S5 must turn green; the harness will say `TODO-NOW-PASSING` when they do.

Findings added to the risk table: **#15** (fresh-device baseline seeding) and **#16** (`synced` while stale). Also observed: the bootstrap flow fixes the administrator's username (sign-in is by e-mail) and only an administrator may pull on purpose; both are unchanged, and encoded in the baseline.

### S1-S5 (done in Sprint 24): sync model v3, protocol and engine

Built as designed, with these differences (all documented in [sync.md](./sync.md)):

- **One more table**, `sync_records` (the versioned value of each record): the architecture kept the version on the learner tables, but those are rewritten whole by the existing writers, so the versions live in their own table and the learner tables are rewritten from it in the same transaction.
- `sync_ops` (idempotency) is in the schema from the start; `conflict_records` is extended, not replaced.
- Backfill: existing rows become version 1 and the user's cursor floor moves above them, so a device that never synced is told `resyncRequired` and takes a snapshot.
- The old section API was **not rejected** (decision 6 became "keep it working on top of the records"): it never erases what it does not mention, and an administrator's manual restore replaces.
- Sync transactions run READ COMMITTED (no gap locks) and a deadlock is retried.
- Notes in conflict are held on the device (no UI yet; S6).

Harness: 15 baseline + 24 protocol + 13 multi-device scenarios pass, including the four that were `TODO` in S0. A Sprint 22.3
regression (request bodies swapped between concurrent requests) was found by it and fixed.
