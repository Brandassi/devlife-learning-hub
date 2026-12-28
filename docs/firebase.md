# DevLife on Firebase (Hosting, Authentication, Cloud Firestore)

The Firebase mode runs the same app on the same browser working copy, signs people in with Firebase Authentication
and keeps each account's learning data in Cloud Firestore. It sits next to the `local`, `mysql` and `hybrid` modes:
none of them was removed, and a build chooses one with `VITE_STORAGE_MODE`.

```
React app (stores) ──► localStorage (working copy, per account) ◄── platform/ownership sets it aside per account
        │
        │  syncService / syncEngine  (sync model v3: records, versions, feed, conflicts)
        ▼
 firestoreSyncClient ──► Cloud Firestore  users/{uid}/…        Firebase Authentication (e-mail + password)
        ▲                                                       Hosting serves frontend/dist (SPA fallback)
        └── the same merge rules as the Java bridge (persistence/firestore/mergeRules.ts)
```

There is no server of ours in the middle. The Spark plan has no Cloud Functions, so everything runs in the browser
and **firestore.rules is the only thing standing between an account and somebody else's data**. The rules are tested
against the real emulator (section 8).

## 1. Configuration

1. Create a Firebase project **on the Spark plan** (no billing account, no card). Add a *Web app*.
2. Turn on *Authentication → Sign-in method → Email/Password*.
3. Create the database: *Firestore Database → Create database* (production mode; the rules below replace the defaults).
4. Copy `frontend/.env.firebase.example` to `frontend/.env.firebase` and fill the four web-app settings. (The repository
   already versions `frontend/.env.firebase` and `frontend/.firebaserc` for project `devlife-137b4`: a fresh checkout
   builds with `npm run build:firebase`; to use another project, edit both.) They identify
   the project and are meant to be public; they are not credentials. **Never** put an Admin SDK key, a service-account
   file or a token in any `VITE_*` variable, in Git or in the frontend.
5. Log in and link the folder (once, on your machine): `npx firebase login`, then `npx firebase use --add`
   (or copy `.firebaserc.example` to `.firebaserc`). Check with `npx firebase projects:list` that it is *your* DevLife project.
6. Publish the rules and indexes: `npm run firebase:rules`.

A build with `VITE_STORAGE_MODE=firebase` and no settings shows **"Firebase não configurado"** with the missing
variable names. It never falls back to a stored profile and has no way in.

## 2. Running it

From the project root or `frontend/`, `npm run dev` starts the frontend in Firebase mode and loads
`frontend/.env.firebase`. Both commands require the frontend dependencies to be installed first. A server already
running must be restarted after this change.

| What | Command (in `frontend/`) |
|---|---|
| Emulators (Auth 9099, Firestore 8080, Hosting 5000) | `npm run firebase:emulators` |
| Dev server against the emulators | `VITE_STORAGE_MODE=firebase VITE_FIREBASE_USE_EMULATORS=true npm run dev` |
| Production-like build | `npm run build:firebase` (reads `.env.firebase`, ships no `public/` folder: the videos are external) |
| Preview channel on Hosting | `npm run firebase:preview` (expires in 7 days; needs `firebase login`) |
| Rules, sync and migration tests | `npm run test:rules` (starts the emulators by itself) |

`VITE_FIREBASE_USE_EMULATORS=true` points the SDK at `127.0.0.1` and uses a `demo-` project that cannot reach a real
one. Do not deploy a build made with it.

Hosting (`firebase.json`) serves `dist`, rewrites every route to `index.html` (so `/drill-cards` opens directly and after
a reload), caches `/assets/**` for a year and `index.html` not at all, and ignores `videos/**`.

## 3. Accounts and roles

* **Sign-up** (login screen → *Criar conta*): Firebase Authentication creates the account; the app writes
  `users/{uid}` (profile) and `usernames/{name}` (a claim, so two accounts cannot share a username) in one batch. The
  rules require the claim and matching new profile in the same batch, and only accept a profile with
  `role: STUDENT`, `status: ACTIVE`, `createdBy: null`. Existing claims remain valid.
* **Sign-in** is by **e-mail** (the username is a profile field; looking up an e-mail by username would expose it).
  *Lembrar sessão* chooses `local` or `session` persistence. A wrong e-mail or password says the same thing.
* **Password recovery** (*Esqueci minha senha*) sends Firebase's reset e-mail and never says whether the address exists.
* **Sign-out** ends the Firebase session, drops the cached profile and goes to `/login`.
* **Changing accounts in one browser.** Each account's learning data is set aside under its `uid` and brought back at
  its next sign-in (`platform/ownership`), the page reloads on every sign-in/out, and another tab signing in as someone
  else reloads this one. Nothing a previous session had pending can be attributed to the new one.
* **Roles** `ADMIN`, `MANAGER`, `MODERATOR`, `STUDENT` are the existing ones; what each may do in the browser is the
  existing table (`platform/identity/permissions`). The role lives in `users/{uid}`.
  * Nobody changes their own role or status (rules). An administrator changes **others'** (Users page).
  * **The first administrator** is made out of band, never by being the first visitor:
    `node scripts/firebase/grantRole.mjs --email EMAIL --role ADMIN --project ID --yes`, with credentials you hold
    (`gcloud auth application-default login`). Without `--yes` it only describes the change.
  * A disabled account (`status: DISABLED`) is turned away at sign-in, is signed out by a live check, and the rules
    give it nothing but its own profile.

### What a Spark project cannot do (and the app says so)

| Function | Why | What the app does |
|---|---|---|
| Create **another person's** account from the Users page | needs the Admin SDK (a server) | says it is not possible; people use *Criar conta*, the administrator then sets the role |
| Change someone else's **password** or **e-mail** | same | says so; use *Esqueci minha senha* |
| **Delete** an account | accounts are never deleted: disable them | says so |
| Custom claims for roles | needs the Admin SDK | the role is in `users/{uid}` and checked by the rules |

## 4. Data model

```
users/{uid}                       profile: firstName, lastName, username, phone, email, role, status, createdBy, …
usernames/{name}                  { uid, claimedAt }   (write-once, never readable)
users/{uid}/sync/cursor           { headSeq, minSeq, epoch, nextConflictId, openConflicts }
users/{uid}/records/{section__key}  one logical record: version, deleted (tombstone), valueJson, deviceId, openConflictId
users/{uid}/changes/{seq}         the feed (append-only): what every other device receives
users/{uid}/ops/{opId}            the outcome of every operation ever applied (idempotency)
users/{uid}/conflicts/{id}        note conflicts waiting for a person, and the ones a rule settled
users/{uid}/devices/{deviceId}    what each device last said about itself (kept by the engine; no page shows it)
users/{uid}/history/{auto}        the engine's sync timeline (no page shows it)
users/{uid}/events/{eventId}      learning events (docs/events.md), idempotent by id
users/{uid}/govRecords/{channel}__{key}     governance / War Room record: channel, key, moment (ISO ms) and its values
users/{uid}/govTombstones/{channel}__{key}  what was cleared on purpose, and when
users/{uid}/govMeta/streak                  the War Room's daily streak
feedback/{id}                     manager feedback for a collaborator (and the collaborator's reply)
```

* The unit is a **record** (`progress|timeline|reviews|practice|notes`, a lesson or an exercise each), exactly as in
  `docs/sync.md`: a lesson's progress is one document, so two devices changing **different** records never meet, and
  there is no big document that one device overwrites whole. Values are stored as JSON text (`valueJson`), which
  Firestore needs (no arrays inside arrays) and the rules can size-limit.
* A **push is a Firestore transaction run by the browser** (chunks of 40 operations): it reads the cursor and the
  records it touches, decides with the pure merge rules, and writes records, feed entries, operation outcomes and
  conflicts together or not at all. Operations carry an id: sending one again returns `DUPLICATE` and changes nothing.
* **Merge rules** (ported from `MergeRules.java`, tested in `scripts/firestoreMergeRules.test.mjs`): progress — the
  highest wins; timeline — the earliest date; reviews — the newest wins, history is the union; practice — the newest
  attempt, the larger count; notes — **manual**: the stored text stays, both texts are kept and a person decides
  (one open conflict per record). A deleted note edited elsewhere is a conflict, not a loss.
* An administrator's explicit **restore** (`saveSnapshot`) replaces sections exactly (`baseVersion = REPLACE`); records
  are never deleted, only tombstoned.

### Governance and War Room records

The three channels of `docs/governance.md` (`incidents`, `audits`, `activities`) travel through the same
`GovernanceTransport` the Java bridge uses, with a Firestore implementation (`persistence/firestore/firestoreGovernance.ts`)
that decides by the **same rules as `GovernanceStore.java`** (`governanceRules.ts`, tested in
`scripts/governanceRules.test.mjs`): the same checks (an invalid record refuses the whole sync), a record is replaced only
by a copy that is not older, a clearing deletes the copies that existed then and leaves a tombstone, and the daily streak
is joined, never shortened. A sync is one transaction. `firestore.rules` repeats the shape checks and refuses an older
copy on its own, a learner reads only their own records, and **ADMIN and MANAGER read a collaborator's** (as the bridge
does). The browser's `localStorage` stays the immediate cache, as in every mode.

## 5. Offline, outages and honesty

* The app works from the **browser's working copy** like in every mode: with no connection (or Firestore down) it keeps
  running, edits are kept, and the conflicts/sync notices say *not synchronized* with the reason. It never shows
  "synchronized" when it is not. When the connection returns the engine pushes what is pending and pulls what it missed
  (tested: edit offline → version stays, back online → pushed).
* An offline **start** works if the browser has seen the account before (the last profile is cached under
  `devlife.auth.firebase-profile.v1`, which only decides what is shown; the rules decide what is allowed).
* Firestore **transactions need the network**: that is why pushes wait while offline instead of queuing inside the SDK.
  The SDK keeps only its memory cache, so no account's data is left on disk by Firebase after sign-out.
* **Quota** (Spark, daily; confirm the current numbers on Firebase's pricing page): 50 000 document reads, 20 000
  writes, 1 GiB stored. A push writes ~3 documents per changed record. In Firebase mode the sync check runs every 30 s
  (flushes still happen at once on hide, page close and on completion actions). Platform loads on
  open and refreshes only on the "Atualizar" button. Governance transactions run at boot only for channels with unsent
  changes or pending removals; Incidentes and Auditoria sync when opened. The `active()` rule check reads the profile
  once. When the quota is exhausted Firestore answers `resource-exhausted`: the sync reports `REMOTE_QUOTA_EXCEEDED`
  (the cloud limit, not the browser's storage), pauses retries and heartbeat for 20 minutes, and the data stays in this
  browser until the quota renews. The API answers `429 QUOTA_EXCEEDED`, never 500.
* Known limit: Platform still reads every user's progress to build its summary, because status lives inside the
  `valueJson` field and cannot be counted server-side without a denormalized field.

## 6. What still depends on the Java/MySQL stack

The production build is **100% Firebase** (`.env.production`: `VITE_STORAGE_MODE=firebase`); the Java bridge and MySQL are
no longer part of it. What is left of them, not migrated and reported as such in the app (never faked):

* **Learning summary** by period (`fetchLearningSummary`): only the focus total is computed (a Firestore sum
  aggregation); the full breakdown was the bridge's aggregation.
* Password/e-mail changes and account creation/deletion by an administrator (section 3).
* The `local`, `mysql` and `hybrid` modes and the bridge still exist in the code (development, the contract tests and the
  migration read MySQL through them) and `docs/persistence.md` describes them; no production build uses them.

### Platform pages

* **Plataforma** and **Análises do sistema** count Firestore accounts and learning records (lessons, timeline,
  practice, reviews and events). Personal notes are readable only by their owner and are excluded from global counts.
  Leaders' progress queries are limited to the permitted record sections.
* The **Sincronização**, **Dispositivos** and **Recuperação** pages and the platform-health and sync cards were removed:
  the data lives in Firestore, there is no bridge or database of ours to watch, and no backup file to restore. The old
  addresses (`/sync`, `/devices`, `/recovery`, `/backup`) go to the Platform. The sync engine still runs in the
  background (the browser keeps a working copy that is sent to Firestore) and note conflicts are still resolved from the
  conflicts notice. A backup of the whole project is the Firestore export (Console → Firestore → Disaster recovery).

## 7. Migrating what exists

**Learning data from a backup file** (`devlife-backup-YYYY-MM-DD.json`, exported before the Backup page was removed): have the person create
their account in the Firebase app once, then:

```
node scripts/firebase/importBackup.mjs --file backup.json --email aluno@exemplo.com --project ID           # dry run
node scripts/firebase/importBackup.mjs --file backup.json --email aluno@exemplo.com --project ID --yes     # writes
```

It validates the file as the app validates a restore, writes **only into the account you name**, compares every record
with what the account holds (keeps what differs unless `--overwrite`), never deletes, ignores mastery (derived), and
feeds the account's change log so every device receives it. The browser's own working copy is never touched: nothing
is erased and nothing is imported from the wrong account.

**Users and their data from MySQL (`migrateFromMysql.mjs`).** One command moves every account of the Java/MySQL stack:

```
node scripts/firebase/migrateFromMysql.mjs --project ID          # dry run: reads MySQL, prints what would happen
node scripts/firebase/migrateFromMysql.mjs --project ID --yes    # writes
```

* **Passwords are not read and nobody has to choose a new one.** The Java service stores BCrypt hashes (`$2a$12$…`) and
  Firebase Authentication imports BCRYPT hashes as they are (`importUsers`), so each person signs in with the same
  e-mail and the same password as before. A hash is not reversible: the clear password never appears.
* **The Firebase `uid` is the MySQL user id**, so every reference (feedback → student/manager, `createdBy`) stays valid.
  Role and status are kept (`gustavo` stays `ADMIN`, so no `grantRole.mjs` is needed for the first administrator).
* **Progress is copied record by record with the versions MySQL has** (`sync_records`: progress, timeline, reviews,
  practice, notes) plus the feed entries, the learning events (`learning_events`) and the manager feedback.
  `xp` and `mastery` are derived and are recomputed by the app.
* **The governance and War Room records move too** (incident resolutions with the streak, OpenAPI audits,
  observed activities and the tombstones of what was cleared): they keep the moment they were made.
* **It is safe to run again:** an account already in Authentication is left alone, a record already in Firestore is kept,
  nothing is deleted.
* Needs the `mysql` client and the same variables as the Java service (`~/.config/devlife/.env`), and your own Firebase
  credentials (`gcloud auth application-default login` or `GOOGLE_APPLICATION_CREDENTIALS`).
* Sign-in in Firebase mode is by **e-mail** (not username). Delete any temporary credentials file after the run.

An administrator who creates the accounts by hand (no MySQL) still uses *Criar conta* in the app and `grantRole.mjs`.

## 8. Tests

* `npm run test:contract` — all contracts, including `firestoreMergeRules` and `firebaseConfig` (no emulator needed).
* `npm run test:rules` — starts the Auth and Firestore emulators and runs `firebase-tests/`:
  * `rules.test.mjs`: a stranger reads/writes nothing; account A cannot read or write B's data; a student cannot
    give themselves a role, activate themselves or create an admin; the first visitor does not become an
    administrator; a manager only reads; an administrator manages others but not themselves; a disabled account reads
    only its profile; username claims; feedback permissions.
  * `syncClient.test.mjs`: sign-up, versions and feed, duplicates, resync, two devices not losing each other's work,
    note conflicts and their resolution, rule-settled conflicts, isolation between accounts, restore, diagnostics, events.
  * `accounts.test.mjs`: the leadership screens (`users`, manager, feedback) through `api()`.
  * `importBackup.test.mjs`: the migration tool, dry run first.
  * `platformStats.test.mjs`: the platform summary and analytics counted from Firestore, and a student refused.
  * `governance.test.mjs`: the governance records (older copy never wins, tombstones, streak, who may read) and what the
    MySQL migration writes, read back by the app.
