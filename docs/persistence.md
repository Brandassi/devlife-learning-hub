# DevLife persistence

How the learner's data is stored, backed up and (optionally) kept in MySQL.

For the current frontend publication approach and API limitations, see [publicacao-vercel.md](publicacao-vercel.md). The former Kubernetes setup is retained only as [historical context](hospedagem-kubernetes.md).

The app works with nothing but the browser. Backup files and MySQL are additive.

## 1. Storage modes

| Mode | Browser storage | MySQL | When MySQL is down |
|---|---|---|---|
| `local` (default) | working copy and only copy | not used | n/a |
| `hybrid` | working copy, always written | written together with the browser | the browser keeps everything; MySQL catches up when it is back |
| `mysql` | working copy | store of record | the browser keeps running; the app reports the problem and keeps retrying |

The mode is chosen at build time for the frontend and at start time for the bridge:

```
frontend/.env.local          VITE_STORAGE_MODE=hybrid   VITE_STORAGE_API_URL=http://localhost:8787
config/storage.properties    storage.mode=hybrid        (or DEVLIFE_STORAGE_MODE=hybrid)
```

`storage.mode` on the Java side only decides whether the bridge talks to MySQL; the frontend flag decides whether the app talks to the bridge. Set both.

> The stores of the app (progress, practice, review, notes) are synchronous and keep their working copy in the browser. That is why `mysql` and `hybrid` share the same working copy and differ in what they promise: in `hybrid` the browser holds a complete durable copy and a MySQL failure is just "pending"; in `mysql` MySQL is the store of record and a failure is reported as an error.

Concept notes (`notes:<conceptId>`) participate in the notes sync section. If two tabs edit the same note, the editor keeps the unsaved draft under `notes:draft:<conceptId>` and asks which version to keep; draft keys are owner-scoped browser data, excluded from search and sync. The Study Notes diary (`devlife.study_notes.v1`), including its questions, remains browser-only and is not synchronized to the account; a temporary diary conflict draft is also kept locally and is owner-scoped.

The governance exercises and the War Room Lab follow the same offline-first rule, with their own tables and endpoints: see [governance.md](governance.md).

## 2. Architecture

```
                            ┌──────────────────────────────┐
  React app (stores)  ───►  │ localStorage  (working copy) │
        │                   └──────────────┬───────────────┘
        │                                  │ LocalStorageProvider
        │  main.tsx: startPersistence()    │
        ▼                                  ▼
 ┌─────────────────┐   reconcile    ┌───────────────┐   HTTP (localhost)   ┌──────────────────────┐   JDBC   ┌───────┐
 │ syncService.ts  │ ─────────────► │ MySqlStorage  │ ───────────────────► │ StorageApiServer     │ ───────► │ MySQL │
 │ (3-way compare) │                │ Provider (TS) │                      │  └ MySqlStorageProvider (Java)  │       │
 └─────────────────┘                └───────────────┘                      └──────────────────────┘          └───────┘
```

Frontend (`frontend/src/persistence/`):

| File | Responsibility |
|---|---|
| `StorageProvider.ts` | the contract: `loadProgress/saveProgress`, `loadTimeline/saveTimeline`, `loadReviews/saveReviews`, `loadExercises/saveExercises`, `loadMastery/saveMastery`, `loadNotes/saveNotes`, `loadSnapshot/saveSnapshot`, `health` |
| `LocalStorageProvider.ts` | the browser's storage. The only file that knows its keys and formats. Multi-key writes are all-or-nothing |
| `MySqlStorageProvider.ts` | client of the Java bridge, with timeouts and error mapping |
| `HybridStorageProvider.ts` | writes both (browser required, MySQL tolerated); reads MySQL first, falls back to the browser when MySQL fails or has nothing |
| `providers.ts` | creates the providers once; `getStorageProvider()` returns the one the mode asks for |
| `syncService.ts` | keeps MySQL in step with the browser (see §5) |
| `backupService.ts`, `backupValidation.ts` | export, validation and restore of backup files |
| `sanitize.ts` | checks every record that comes from outside, one record at a time |
| `config.ts`, `errors.ts`, `storageMessages.ts`, `schema.ts`, `signature.ts`, `snapshot.ts` | configuration, error codes, user messages, types, fingerprints |

Java (`src/main/java/com/devlife/persistence/`): `StorageApiServer` (HTTP bridge, loopback only, CORS for localhost origins), `MySqlStorageProvider` (JDBC), `SchemaInstaller`, `StorageConfig`, `SqlErrors` (SQL error → code), `StorageServerRunner` (`--init-schema`, `--check`, or serve).

A browser cannot speak JDBC, so the bridge is required for `mysql` and `hybrid`.

Since Sprint 21.5 the bridge uses one HikariCP pool, survives MySQL outages and reconnects by itself, and is started and validated by `npm run devlife`: see [runtime.md](./runtime.md). Since Sprint 22 every learner row belongs to a user: see [ownership.md](./ownership.md).

## 3. Backup file

`devlife-backup-YYYY-MM-DD.json`, schema version 1:

```json
{
  "version": 1,
  "createdAt": "2026-11-09T15:41:07.412Z",
  "progress": { "lastConceptId": "...", "concepts": { "<conceptId>": { "currentTime": 0, "duration": 0, "watchedPercent": 0, "status": "COMPLETED" } } },
  "reviews":  { "history": { "<conceptId>": [ { "at": "...", "outcome": "passed", "correct": 3, "total": 4, "scoreBefore": 40, "scoreAfter": 80 } ] },
                "schedule": { "<conceptId>": { "lastReviewedAt": "...", "lastInteractionAt": "...", "reviewCount": 1, "successfulReviews": 1, "failedReviews": 0, "reviewScore": 80 } } },
  "practice": { "results": { "<exerciseId>": { "correct": true, "attempts": 2, "score": 10, "lastAnswer": "0", "lastAttemptAt": "...", "conceptId": "..." } } },
  "mastery":  { "snapshotAt": "...", "concepts": { "<conceptId>": { "percentage": 50, "status": "IN_PROGRESS", "videoCompleted": true, "practiceCorrect": 0, "practiceTotal": 3, "reviewPassed": 1, "reviewTotal": 1 } } },
  "timeline": { "lessons": [ { "conceptId": "...", "startedAt": "...", "completedAt": "..." } ] },
  "notes":    { "concepts": { "<conceptId>": "text" } }
}
```

A full example is in [`examples/devlife-backup-example.json`](./examples/devlife-backup-example.json).

- Required sections: `progress`, `reviews`, `practice`, `mastery`, `timeline`. `notes` is optional (a file without it is valid).
- Legacy `xp`, `xpEarned`, and `xpAvailable` fields are ignored during restore and are never included in responses.
- `notes` is optional because personal notes cannot be regenerated.
- **Not included** (everything the app regenerates): `concepts.json`, `graph.json`, `knowledgeAreas.json`, `conceptContent.json`, `conceptResources.json`, courses, videos.
- `mastery` is derived from progress, practice and review. It is exported for reference and **ignored on restore**: the app recomputes it.
- Diagnosis has no data of its own: it is derived from practice and review, which are in the file.
- Practice keeps only the **latest** attempt of each exercise plus the attempt count; the app does not keep a per-attempt history, so a backup cannot either.
- Dates are ISO 8601 UTC. Lessons completed before dates were recorded have none, and the backup does not invent them.
- A learner who never watched a video inside the app still has the progress the generated data starts from; the export includes it.

## 4. Restore workflow

1. **Choose a file** (Backup page → *Restaurar backup*).
2. **Validation** (nothing is changed yet). Errors:

   | Code | When |
   |---|---|
   | `CORRUPT_BACKUP` | not valid JSON, or larger than 16 MB |
   | `INVALID_STRUCTURE` | not an object, no `version`, bad `createdAt`, or a section that is not an object |
   | `UNSUPPORTED_VERSION` | `version` is not 1 |
   | `MISSING_SECTION` | a required section is absent (the message lists which) |

3. **Per-record checks.** Invalid records, and records about concepts or exercises that no longer exist, are dropped and **counted**; the page lists them. One bad record never hides the good ones.
4. **Preview.** A table compares the file with the current data: concepts completed, review records, exercise records, timeline entries, mastery records, and notes. Changed rows are highlighted.
5. **Confirmation.** The restore button stays disabled until the learner ticks *"Entendo que isto substitui o progresso atual"*. A second box (on by default) downloads `devlife-backup-YYYY-MM-DD-before-restore.json` first.
6. **Write.** All browser keys are written together; if any write fails (for example, quota) the keys already written are put back and nothing changes. Then, in `mysql`/`hybrid`, MySQL receives the same data; if that fails the restore stands and the page says MySQL is behind.
7. **Reload.** The stores hold the old data in memory and would write it back over the restore, so the page reloads and shows the outcome once.

A missing `notes` section keeps the current notes.

## 5. Synchronisation (mysql and hybrid)

- **At startup**, before the app and its stores are imported (`main.tsx`), MySQL is read and compared with the browser. It never waits more than a few seconds: with MySQL down the app starts on the browser's copy.
- **While running**, every 4 s (and when the tab is hidden) the browser's data is fingerprinted; a change is pushed to MySQL. Failures back off up to 60 s.
- **Nothing is overwritten blindly.** The fingerprint of each side is compared with the one it had at the last sync:

  | Browser changed | MySQL changed | Result |
  |---|---|---|
  | no | no | in sync |
  | yes | no | browser → MySQL |
  | no | yes | MySQL → browser (applied at startup or by *Sincronizar agora*, followed by a reload) |
  | yes | yes (and different) | **conflict**: the Backup page shows both sides and the learner picks one |

- Known limit: the conflict check works on the whole data set, not per section. Two devices used at the same time can therefore report a conflict even when they touched different sections.
- The learner can also press *Testar conexão* and *Sincronizar agora* on the Backup page.

## 6. MySQL

Database `devlife`, utf8mb4, all moments in UTC. The schema is [`src/main/resources/db/schema.sql`](../src/main/resources/db/schema.sql) (idempotent).

Generated content stays in JSON, so `concept_id` and `exercise_id` are plain keys into those files, not foreign keys.

| Table | Holds |
|---|---|
| `progress` | per concept: position, duration, watched %, status, last played |
| `timeline_events` | `lesson_started` / `lesson_completed` per concept, with date |
| `exercise_attempts` | latest attempt per exercise, attempt count, score, answer |
| `review_schedule` | per concept: counters and score the scheduler needs |
| `review_history` | every finished review |
| `mastery` | snapshot of the (derived) mastery model |
| `xp_history` | legacy XP awards; retained in existing schemas but no longer read or exposed |
| `notes` | personal notes (**added**: not regenerable) |

```mermaid
erDiagram
    progress {
        varchar concept_id PK
        double current_seconds
        double duration_seconds
        double watched_percent
        varchar status
        tinyint is_last_played
    }
    timeline_events {
        bigint id PK
        varchar concept_id "UNIQUE with event_type"
        varchar event_type
        datetime occurred_at
    }
    exercise_attempts {
        varchar exercise_id PK
        varchar concept_id
        tinyint correct
        int attempts
        double score
        text last_answer
        datetime last_attempt_at
        text fingerprint
    }
    review_schedule {
        varchar concept_id PK
        datetime last_reviewed_at
        datetime last_interaction_at
        int review_count
        int successful_reviews
        int failed_reviews
        double review_score
    }
    review_history {
        bigint id PK
        varchar concept_id FK
        datetime reviewed_at
        varchar outcome
        int correct
        int total
        double score_before
        double score_after
    }
    mastery {
        varchar concept_id PK
        int percentage
        varchar status
        tinyint video_completed
        int practice_correct
        int practice_total
        int review_passed
        int review_total
        int xp_earned
        int xp_available
        datetime snapshot_at
    }
    xp_history {
        varchar exercise_id PK
        double points
        text fingerprint
        datetime awarded_at
    }
    notes {
        varchar concept_id PK
        mediumtext content
    }
    review_schedule ||--o{ review_history : "concept_id (ON DELETE CASCADE)"
    progress ||..o| timeline_events : "concept_id (key into concepts.json)"
    progress ||..o| mastery : "concept_id (key into concepts.json)"
    exercise_attempts ||..o| xp_history : "exercise_id (key into exercises.json)"
```

Dotted lines are shared keys into the JSON files, not database constraints.

The same database also holds the platform's accounts (`users`, `auth_sessions`), which are not learner data and are not part of the backup: see [authentication.md](authentication.md). Since Sprint 21 every learner-data endpoint of the bridge needs a signed-in user (`Authorization: Bearer <session token>`); `GET /api/health` stays open but only tells administrators where the database is.

### Running it

```
# 1. a database and a user (once)
CREATE DATABASE devlife CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'devlife'@'localhost' IDENTIFIED BY '<password>';
GRANT ALL ON devlife.* TO 'devlife'@'localhost';

# 2. the tables (once; safe to repeat)
export DEVLIFE_MYSQL_PASSWORD='<password>'
mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner -Dexec.args=--init-schema

# 3. check the connection
mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner -Dexec.args=--check

# 4. start the bridge
DEVLIFE_STORAGE_MODE=hybrid mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner

# 5. start the frontend in hybrid mode
cd frontend && VITE_STORAGE_MODE=hybrid npm run dev
```

(`devlife.main` defaults to the JSON export runner, so a plain `mvn exec:java` still exports the knowledge files as before.)

### Failures

| Situation | Code | What the learner sees |
|---|---|---|
| bridge not running | `SERVER_UNREACHABLE` | "Servidor de persistência fora do ar" |
| MySQL not accepting connections | `CONNECTION_REFUSED` | "Conexão com o MySQL recusada" |
| timeout, network, lost connection | `DATABASE_UNAVAILABLE` | "MySQL indisponível" |
| wrong user or password | `INVALID_CREDENTIALS` | "Usuário ou senha do MySQL inválidos" |
| database `devlife` absent | `MISSING_DATABASE` | "O banco devlife não existe" |
| tables absent | `MISSING_SCHEMA` | "Tabelas do DevLife ausentes no MySQL" (lists them) |
| data the schema rejects | `INVALID_DATA` | "O MySQL recusou os dados" |
| bridge in `local` mode | `STORAGE_DISABLED` | "A ponte está em modo local" |

In every case the app keeps running on the browser's copy and the Backup page shows the reason and what to do about it.

Security: the bridge listens on `127.0.0.1` only and answers CORS only to `localhost` origins. Keep the password in `DEVLIFE_MYSQL_PASSWORD`, not in a file.
