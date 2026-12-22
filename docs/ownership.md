# Ownership (Sprint 22)

Every piece of learning data belongs to a user. Every device belongs to a user. Every session belongs to a user and to one of that user's devices. Nothing in the platform serves one person's learning data to another.

Authentication, sessions, roles and the bootstrap-administrator flow are unchanged: this sprint adds *who owns what* underneath them.

## 1. Model

```
users ──┬── progress, timeline_events, exercise_attempts, review_schedule,
        │   review_history, mastery, xp_history (legacy), notes (user_id, first in every key)
        ├── devices            (owner_user_id, id)           a browser installation, as ONE user's device
        ├── auth_sessions      (user_id, device_id) ──► devices (owner_user_id, id)
        ├── sync_events        (user_id, device_id, session_id, ...)   the sync trail
        └── conflict_records   (user_id, device_id, state, created_at) foundation, unused
```

- **Learning data**: `user_id CHAR(36) NOT NULL`, foreign key to `users`, and the user first in every primary/unique key, so two users can own the same `concept_id` and "everything of this user" is an index range. Every statement in `MySqlStorageProvider` takes the user as a parameter (`WHERE user_id = ?`); there is no code path without it.
- **Devices**: the primary key is `(owner_user_id, id)`. The same browser used by two people is **two devices, one per owner**, so Sprint 21 login keeps working for everybody on a shared browser. `revoked_at` is the place for future revocation (not enforced); nothing transfers a device between users.
- **Sessions**: `auth_sessions (user_id, device_id)` has a composite foreign key to `devices (owner_user_id, id)`: the database itself refuses a session bound to a device its user does not own (*Ownership Validation*, *Device Session Binding*). `createSession` registers the device and opens the session in one transaction. `device_id` stays `NULL` for clients that send none.
- **Sync events** (`sync_events`): every save (`push`) the bridge performs and every manual pull (`pull`) is recorded with user, device and session, section, status, record count and error code. Device and session are plain values (not foreign keys): the trail outlives them. Kept 90 days. The browser's own sync history already carried `userId`, `deviceId`, `sessionId` (Sprint 20).
- **ConflictRecord** (`conflict_records`, `OwnershipStore.ConflictRecord`): `user_id`, `device_id`, `created_at`, `state` (`DETECTED`/`RESOLVED`/`DISMISSED`). No detection, no resolution and no UI yet: Sprint 23 builds on it without a schema change.

## 2. Migration (`npm run devlife:migrate`)

`OwnershipMigration` (migration 2; migration 1 is the Sprint 21 baseline, both recorded in `schema_migrations`):

1. adds `user_id` (nullable) to the eight learning tables;
2. assigns **every existing row to the bootstrap administrator** (`users.bootstrap_slot = 1`, *Gustavo Silva Brandassi dos Santos*), and fails, changing nothing else, if some row has no owner to go to;
3. makes `user_id` `NOT NULL` and puts it first in every key; replaces the old indexes with per-user ones; adds the foreign keys (including `review_history → review_schedule` on `(user_id, concept_id)`);
4. registers every `(user, device)` already seen in `auth_sessions` as that user's device and binds the sessions with the foreign key;
5. counts the rows of every table before and after and **fails if any count differs**;
6. records the migration.

It never deletes or rewrites a row, and every step first looks at the database, so it is safe on a new, an old or a half-migrated database, and safe to run again. `db/schema.sql` is the shape of a *new* database; a migrated one is identical to it (verified by comparing columns, keys and constraints). The command prints the report (rows before/after, rows assigned, devices registered) and recommends a `mysqldump` first. MySQL cannot roll back DDL, so the safety is in the order: columns first, data assigned and verified, keys last; an interruption leaves the data in place and the migration resumable.

Limitation: learning data with **no** administrator in `users` has no owner to receive it. In practice this cannot happen for a database that has been used with Sprint 21 accounts (the bootstrap administrator exists); if it does, the migration stops with a message and nothing is lost.

`npm run devlife` refuses to start on an unmigrated database (*Migração necessária*), and `devlife:status`/the preflight check that every learning table has a required `user_id` and the migration is recorded.

## 3. API: everything runs as the signed-in user

`StorageApiServer.authorize` resolves the session to a `Principal` and passes `principal.user().id()` to every `StorageProvider` call. The user is never taken from the request (no `userId` parameter exists):

| Request | Result |
|---|---|
| `GET /api/{progress,timeline,reviews,practice,mastery,notes,snapshot}` | the **authenticated user's** rows |
| `PUT /api/...` | replaces **only the authenticated user's** rows |
| no / invalid token | 401 |

Administrators use the same routes and get *their own* data. What they additionally get is statistics and metadata:

| Request (ADMIN, `platform:view`) | Result |
|---|---|
| `GET /api/platform/ownership` | per user: devices, open sessions, number of learning records, last sync; every device with its owner; the latest sync events (user, device, session, operation, status, count). **Never learning content.** |
| `GET /api/platform/health` | adds `ownedUsers` (users that own learning data), `ownedDevices`, `ownedSessions` (open sessions) |
| `GET /api/platform/analytics` | totals only; the per-event feed was removed because it listed everybody's learning events |

A student gets 403 on all of them. The device name travels in `X-DevLife-Device-Name` (URL-encoded) next to `X-DevLife-Device`.

The legacy `xp_history` table is retained for existing databases but is not exposed by the API.

## 4. The browser

The server separates users; the browser's storage is one place per origin and the app's stores read fixed keys, so two accounts on one browser would read, and through the sync write, each other's data. `platform/ownership/localOwnership.ts` runs before anything loads:

- the browser records whose learning data its keys hold (`devlife.owner.v1`);
- when someone else signs in, the previous owner's keys are **moved** (copied first, then removed) to `devlife.stash.<user>.<key>`, and the new user's own are moved back; nothing is deleted;
- data that predates this (no owner) belongs to the bootstrap administrator, as in the migration: he keeps it in place, anybody else starts clean and it waits for him in the `legacy` stash;
- another tab signing somebody else in reloads this tab (`storage` event).

The switch records its owners, keys and phase before moving data. If it is interrupted,
the next sign-in resumes it before opening the app or starting sync. Conflicting copies
or unavailable storage stop the app rather than overwrite data. Free storage and reload;
if the error remains, contact support without clearing browser data. An older pending
marker without this information cannot be resumed automatically and also requires support.
Storage migration is deferred while a switch is pending.

Shared on purpose: the auth token, the device registry, flash messages and the graph layout cache.

The Platform area has a new **Propriedade** page (`/ownership`, admin only) and the Runtime card shows Owned Users / Devices / Sessions.

### Old browsers migrate by themselves (Sprint 22.2)

Nobody has to clear the browser's storage. At every start `migrateStorage()` reads which generation wrote it and brings it up to date without touching the learner's data:

| Browser | Detected as | What happens |
|---|---|---|
| nothing of DevLife | `fresh` | marked version 2; binds to whoever signs in |
| Sprint 21 / 21.5 (learning data, no owner, no marker) | `legacy` | marked version 2 (`migratedFrom: 1`); the data is the bootstrap administrator's: he claims it in place at sign-in, anybody else starts clean and it waits in the `legacy` stash for him |
| Sprint 22 (owner, no marker) | `current` | marked version 2 |
| any of them with an unreadable or unknown-version `devlife.sync.v1` | | that one record is dropped (the next sync compares both sides again); the data stays |

The owner (`devlife.owner.v1`) is only written when somebody signs in, because until then nobody owns anything: `null` on the login page is correct, not a failure. The storage marker is `devlife.storage.v1`. `scripts/localOwnership.test.mjs` covers all of this (`npm run test:contract`).

### Startup diagnostics (DevTools console)

Printed at start-up and whenever the answer changes; `window.devlifeDiagnostics()` prints and returns them any time:

```
[devlife] startup diagnostics (not signed in)
  Current Origin   http://localhost:5173
  Ownership State  unbound: legacy data without owner (belongs to the bootstrap administrator; bound at sign-in)
  Storage Version  v2 (current v2) | generation: current (migrated from v1) | migrated at start-up: ...
  Health State     UP (database UP, authentication UP, sync UP, devices UP) in 12 ms [http://localhost:8787/api/health]
  Sync State       not started (nobody signed in: the synchronization runs only for a signed-in user)
  API URL          http://localhost:8787 (as configured)
```

When the bridge cannot be reached, Health State says *why* (`network`: nothing answers or the browser cannot reach that port; `timeout`; `http`; `invalid`: something answered that is not DevLife) and the login page shows the same reason under the banner.

### The API URL heals itself

The bridge listens on the machine's loopback; the page may be somewhere that cannot reach that port directly (a remote or WSL workspace that forwards only the page's port, another host name, a blocked port). The dev server therefore proxies `/api` to the bridge (`vite.config.ts`, port from `DEVLIFE_API_PORT` or `config/storage.properties`), and at start-up (and on every failed health check) the app asks the configured URL and the page's own origin at the same time: the configured one wins when it answers; otherwise the page switches to its own origin by itself and says so in the console.

## 5. Verified

On a database shaped like Sprint 21 (bootstrap administrator, one student, learning data in every table, five sessions on three devices): the preflight refuses it; the migration assigns all 14 rows to the administrator, preserves every count, registers 3 devices, and a second run changes nothing; the migrated schema equals a fresh one; the student reads empty data from every route, saves her own (same `concept_id` as the administrator's) and the administrator's data is untouched; the database rejects binding a session to another user's device; a student gets 403 on the platform routes; and in a browser, signing in as the student on the administrator's browser shows only her data while his is stashed and comes back on his next sign-in.

## 6. Preparation for Sprint 23

One user, several devices (`devices`), independent sessions (`auth_sessions` bound to a device), the sync trail with user/device/session (`sync_events`) and a place for conflicts (`conflict_records`): multi-device synchronization, conflict detection and resolution need no database redesign.
