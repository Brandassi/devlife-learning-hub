# Sprint 22.1: Runtime Recovery, Audit & Release Validation

Everything below was produced by running the platform (scratch MySQL 8.4 on port 3399, never the real database), not by reading code. Where something failed, it says so.

## 1. Runtime recovery: the `ClassNotFoundException`

**Reproduced.** Removing one class file (`PreflightRunner.class`) while `target/.devlife-build` said "built" gave exactly:
`Could not find or load main class com.devlife.runtime.PreflightRunner / Caused by: java.lang.ClassNotFoundException`.

**Root causes** (all in the launcher, not in the Java):

1. The build check trusted a timestamp stamp (`target/.devlife-build`) instead of the class files. Anything that changes `target/classes` behind the launcher's back (the VS Code Java language server rebuilding the project, `mvn clean`, an interrupted `mvn compile`, a partial build) left a "fresh" stamp over missing or truncated classes.
2. Nothing verified that the classes could be loaded before using them.
3. A failure showed only the raw JVM message.

**Fix** (`runtime/lib/java.mjs`, one module owns all of it):

| Requirement | What was done |
|---|---|
| Same classpath for PreflightRunner and the bridge, no duplicated logic | `resolveClasspath()` runs once; `javaArgs()` builds the `-cp ...` for PreflightRunner, StorageServerRunner (the bridge), the migration and the class verification. There is no other place that builds a classpath. |
| Print `Resolved Classpath` | Printed (one entry per line, with ✓/✗ per entry) before PreflightRunner runs. |
| Validate `target/classes` and `PreflightRunner.class` | `buildState()` compares **every** `src/main/java/**/*.java` with its `.class` (missing, or older than the source), the four required classes and the resources. |
| Missing → `PreflightRunner was not compiled.` + automatic `mvn compile` | Done, message verbatim; `target/classes` missing also runs `mvn compile`. |
| Class cannot be loaded → Requested Class / Classpath Used / target/classes Status | Done (see the diagnostics below), including the JVM's own error and the file size. |
| After compiling, verify PreflightRunner, StorageServerRunner, RuntimeMonitor, OwnershipMigration load | `java -cp <same classpath> ...PreflightRunner --verify-classes` loads each with `Class.forName`; the launcher prints `Classes da ponte carregam`. |
| Self-healing | A load failure triggers `mvn clean compile` once (a plain compile would not replace a corrupted-but-newer `.class`), re-resolves the classpath (clean deletes `target/devlife.classpath`) and verifies again. A dependency jar that disappeared from `~/.m2`, or a stale `devlife.classpath`, regenerates the classpath. |

**Failure modes exercised** (all healed without intervention, except the last, which shows diagnostics):

| Scenario | Result |
|---|---|
| `target/` removed (fresh clone) | compiled, dependencies resolved, everything started |
| `PreflightRunner.class` removed | `! PreflightRunner was not compiled.` → `mvn compile` → continued |
| `target/classes` removed | `! target/classes não existe.` → `mvn compile` → continued |
| `devlife.classpath` points at a jar that no longer exists | dependencies re-resolved |
| `RuntimeMonitor.class` truncated to 0 bytes, newer mtime | not noticed by timestamps; caught by the load check → `mvn clean compile` → continued |
| Same, with Maven forced to fail | stops with the diagnostics below |

```
Erro:
A classe com.devlife.runtime.RuntimeMonitor não pôde ser carregada
Por quê:
  Requested Class: com.devlife.runtime.RuntimeMonitor
  Erro da JVM: ClassFormatError: Truncated class file

  Classpath Used:
    ✓ .../devlife-learning-hub/target/classes
    ✓ .../.m2/repository/com/fasterxml/jackson/core/jackson-databind/2.22.4/jackson-databind-2.22.4.jar
    ... (all entries)

  target/classes Status:
    existe: .../devlife-learning-hub/target/classes
    70 arquivos .class (43 fontes .java)
    target/classes/com/devlife/runtime/RuntimeMonitor.class: presente, mas VAZIO (0 bytes): arquivo corrompido
    nenhuma classe ausente

  A recompilação também falhou:
  O Maven não conseguiu compilar a ponte.
  [ERROR] BUILD FAILURE (test shim: Maven forced to fail)
Como corrigir:
  Rode mvn compile na raiz do projeto e veja se ele termina sem erros.
  Se o Language Server do VS Code está reconstruindo o projeto, espere ele terminar e rode npm run devlife de novo.
```

**Limit:** if the language server is rewriting `target/classes` *at the same moment*, a run can still catch a half-written file; the launcher then rebuilds once and verifies, which is the self-healing path above.

## 2. Runtime UX

Long operations report as specified (Maven compile, dependency resolution, `npm install`, the bridge, Vite, the migration):

```
  Compilando fontes Java...
  43 arquivos detectados

  Ainda compilando...                      (5 s)

  Aguardando Maven...                      (10 s)

  Build em andamento.                      (15 s)
  Isso é normal após alterações de dependências.
  ✓ Build da ponte concluído (17s)
```

Bridge: `Aguardando ponte Java...` then `Pool MySQL inicializado`, `Watchdog inicializado`, `Bridge pronta`: these are **real events read from `logs/runtime.log`** (`database-up`, `watchdog-started`, `ready`), not timers. Frontend: `Aguardando frontend...` (process started, port not open) → `Aguardando Vite...` (port open, app not served) → `Frontend pronto`.

A **new database** (no database, or none of the DevLife tables) is installed automatically (nothing to lose). A database that has *some* tables but is old or incomplete is **never** touched by `npm run devlife`: it stops with "migração necessária" (`npm run devlife:migrate`), because that is a decision about your data.

## 3. Regression found and fixed by the audit

**Sync Center / platform health reported MySQL as down while it was up** (introduced in Sprint 21.5). `GET /api/health` began returning `"status": "UP"`, but the browser's storage health only accepted `"ok"`, so every healthy check was treated as a database error ("o bridge responde, mas o banco de dados não está disponível", "Requer ação" on the Platform page). Fixed in `frontend/src/persistence/healthBody.ts` (reads the per-component `sync` state, still understands the old body) with a contract test (`npm run test:contract`, 6 tests). After the fix, on a clean browser: **Sincronização: Tudo em dia, Saúde da plataforma: Saudável**.

## 4. Full platform audit (18 items)

`api.sh` ran against a pristine migrated Sprint 21 database: **61 passed, 0 failed.** (Two earlier "failures" were mistakes in the test script itself, an f-string quoting error and a wrong expected status: disabling a user revokes the session, so 401 is right. Fixed in the script and re-run from scratch.)

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Authentication | OK | login, wrong password → 401 `LOGIN_FAILED`, session, logout → 401 |
| 2 | Bootstrap administrator | OK | `available` true → creates Gustavo (`bootstrap_slot=1`, `createdBy: null`) → false; second bootstrap → 409; last admin cannot be disabled (409) |
| 3 | Session ownership | OK | session row = user + device; DB rejects a session on another user's device (FK 1452) |
| 4 | Device ownership | OK | same browser id, two owners → two rows with their own names |
| 5 | User ownership | OK | student starts empty on every route; saves the same `concept_id` as the admin; admin untouched; `?userId=` ignored |
| 6 | Sync events | OK | saves recorded with user + device + session; manual pull recorded; student cannot use the manual intent (403) |
| 7 | Conflict records | OK (foundation) | `openConflict`/`conflictsOf` through the real Java class; other user sees `[]`; unknown user rejected by FK; no API (404) |
| 8 | Runtime health | OK | MySQL killed: `/api/health` DOWN in 8 s, login answers 503 in 9 ms (no hang), token **not** invalidated; MySQL back: UP in 11 s, same token works, no restart |
| 9 | Platform health | OK | see 6 |
| 10 | Ownership dashboard | OK | screenshots; counts only |
| 11 | Recovery flow | OK | admin snapshot export/restore returns identical data; the student's data untouched; student restore needs the manual intent (403); page loads |
| 12 | Browser ownership isolation | OK | admin ↔ student on one browser: each sees only their own, the other's keys stashed, restored on return |
| 13 | Migration idempotency | OK | second run: 0 rows assigned, rows unchanged, 0 devices registered |
| 14 | localStorage ownership | OK | `devlife.owner.v1`; stash/restore verified in both directions |
| 15 | Route protection | OK | every data/admin endpoint 401 without a token; 8 admin pages blocked for the student |
| 16 | Admin permissions | OK | 200 on all platform endpoints |
| 17 | Student permissions | OK | 403 on all platform endpoints, 200 on own learning data only |
| 18 | Responsive layout | OK | see 7 |

Full output of the 61 checks:

```
=== 1. AUTHENTICATION
PASS  login admin returns a token  [yes]
PASS  login student returns a token  [yes]
PASS  wrong password -> 401 LOGIN_FAILED  [401 LOGIN_FAILED]
PASS  session of admin says ADMIN  [ADMIN]
PASS  session of student says STUDENT  [STUDENT]
PASS  after logout the token is refused (401)  [401]
=== 2. BOOTSTRAP ADMINISTRATOR
PASS  bootstrap no longer available (admin exists)  [False]
PASS  second bootstrap refused -> 409  [409]
PASS  the bootstrap administrator is Gustavo (bootstrap_slot=1)  [gustavo]
=== 3. SESSION OWNERSHIP (session -> user + device, enforced by FK)
PASS  student session row: user=ana, device=dev_audit_g  [ana.teste dev_audit_g]
PASS  DB refuses a session bound to ANOTHER user's device (FK 1452)  [1452]
PASS  every session has a user and (when set) an owned device  [0]
=== 4. DEVICE OWNERSHIP
PASS  same browser id, two owners -> 2 device rows  [2]
PASS  device names stored per owner  [Audit Ana,Audit Gustavo]
PASS  legacy sessions' devices were registered by the migration  [dev_desktop,dev_notebook_trabalho]
=== 5. USER OWNERSHIP (isolation)
PASS  admin keeps the legacy data (3 concepts)  [3]
PASS  student starts empty  [0]
PASS  student saved her own progress (same concept id)  [IN_PROGRESS]
PASS  admin's same concept is untouched  [COMPLETED]
PASS  admin's note untouched  [minha nota sobre variáveis]
PASS  student's note is her own  [nota da Ana]
PASS  student timeline is empty  [0]
PASS  student reviews is empty  [0]
PASS  student practice is empty  [0]
PASS  student xp is empty  [0]
PASS  student mastery is empty  [0]
PASS  no way to ask for another user: ?userId= is ignored  [1]
PASS  no token -> 401 on learning data  [401]
=== 6. SYNC EVENTS (user, device, session)
PASS  student's saves were recorded with her session+device  [ana.teste dev_audit_g 196c5dfe-cc8f-4994-a022-b5de77ae7774 push]
PASS  sync_events rows all carry a user  [0]
PASS  admin's manual pull is recorded too  [pull]
PASS  student cannot use the manual intent -> 403  [403]
=== 11. RECOVERY FLOW (snapshot export/restore stays inside the owner)
PASS  admin snapshot has his 3 concepts  [3]
PASS  restoring the admin snapshot as ADMIN works (200)  [200]
PASS  ...admin data identical after restore (progress practice review-history notes xp)  [3 2 2 1 1]
PASS  ...and the student's data was NOT touched by it  [IN_PROGRESS]
PASS  student restoring a snapshot needs the manual intent (403 for student)  [403]
PASS  ...student still holds only her own data  [1]
=== 15/16/17. ROUTE PROTECTION + ADMIN vs STUDENT PERMISSIONS (anon / student / admin)
PASS  GET /api/auth/session  anon/student/admin  [401/200/200]
PASS  GET /api/users  anon/student/admin  [401/403/200]
PASS  GET /api/platform/summary  anon/student/admin  [401/403/200]
PASS  GET /api/platform/analytics  anon/student/admin  [401/403/200]
PASS  GET /api/platform/devices  anon/student/admin  [401/403/200]
PASS  GET /api/platform/roles  anon/student/admin  [401/403/200]
PASS  GET /api/platform/health  anon/student/admin  [401/403/200]
PASS  GET /api/platform/ownership  anon/student/admin  [401/403/200]
PASS  GET /api/progress  anon/student/admin  [401/200/200]
PASS  GET /api/timeline  anon/student/admin  [401/200/200]
PASS  GET /api/reviews  anon/student/admin  [401/200/200]
PASS  GET /api/practice  anon/student/admin  [401/200/200]
PASS  GET /api/xp  anon/student/admin  [401/200/200]
PASS  GET /api/mastery  anon/student/admin  [401/200/200]
PASS  GET /api/notes  anon/student/admin  [401/200/200]
PASS  GET /api/snapshot  anon/student/admin  [401/200/200]
PASS  student cannot create users (POST /api/users) -> 403  [403]
PASS  no conflict API exists (foundation only) -> 404  [404]
=== USERS: admin creates / disables a user (Sprint 21 rules intact)
PASS  admin created a student  [yes]
PASS  new student starts with isolated empty data  [0]
PASS  disabling revokes the user's session: token refused (401)  [401]
PASS  disabled user cannot sign in again (403)  [403]
PASS  the last administrator cannot be disabled (409)  [409]

RESULT: 61 passed, 0 failed
```

## 5. Database audit (migrated Sprint 21 database)

### Rows before / after (and content fingerprints)

```
BEFORE                                  AFTER
+-------------------+---+
| t                 | n |
+-------------------+---+
| progress          | 3 |
| timeline_events   | 3 |
| exercise_attempts | 2 |
| review_schedule   | 1 |
| review_history    | 2 |
| mastery           | 1 |
| xp_history        | 1 |
| notes             | 1 |
| users             | 2 |
| auth_sessions     | 5 |
+-------------------+---+
+-------------------+---+
| t                 | n |
+-------------------+---+
| progress          | 3 |
| timeline_events   | 3 |
| exercise_attempts | 2 |
| review_schedule   | 1 |
| review_history    | 2 |
| mastery           | 1 |
| xp_history        | 1 |
| notes             | 1 |
| users             | 2 |
| auth_sessions     | 5 |
+-------------------+---+
```

MD5 of the content of progress, notes, review_history and exercise_attempts: identical before and after (`f1f48d8b…`, `967d36bf…`, `b3921776…`, `16174775…`).

```
Schema pronto em 'devlife_legacy'.
Dono dos dados de aprendizado existentes: Gustavo Silva Brandassi dos Santos (11111111-1111-1111-1111-111111111111)
  progress           linhas antes: 3      depois: 3      atribuídas ao dono: 3
  timeline_events    linhas antes: 3      depois: 3      atribuídas ao dono: 3
  exercise_attempts  linhas antes: 2      depois: 2      atribuídas ao dono: 2
  review_schedule    linhas antes: 1      depois: 1      atribuídas ao dono: 1
  review_history     linhas antes: 2      depois: 2      atribuídas ao dono: 2
  mastery            linhas antes: 1      depois: 1      atribuídas ao dono: 1
  xp_history         linhas antes: 1      depois: 1      atribuídas ao dono: 1
  notes              linhas antes: 1      depois: 1      atribuídas ao dono: 1
Linhas preservadas: sim
Dispositivos registrados a partir das sessões: 3

✓ Migração concluída.
```

### Ownership assignment

```
+-------------------+--------------------------------------+---+
| t                 | user_id                              | n |
+-------------------+--------------------------------------+---+
| progress          | 11111111-1111-1111-1111-111111111111 | 3 |
| timeline_events   | 11111111-1111-1111-1111-111111111111 | 3 |
| exercise_attempts | 11111111-1111-1111-1111-111111111111 | 2 |
| review_schedule   | 11111111-1111-1111-1111-111111111111 | 1 |
| review_history    | 11111111-1111-1111-1111-111111111111 | 2 |
| mastery           | 11111111-1111-1111-1111-111111111111 | 1 |
| xp_history        | 11111111-1111-1111-1111-111111111111 | 1 |
| notes             | 11111111-1111-1111-1111-111111111111 | 1 |
+-------------------+--------------------------------------+---+
+--------------------------------------+------------------------------------+----------+-------+----------------+
| id                                   | name                               | username | role  | bootstrap_slot |
+--------------------------------------+------------------------------------+----------+-------+----------------+
| 11111111-1111-1111-1111-111111111111 | Gustavo Silva Brandassi dos Santos | gustavo  | ADMIN |              1 |
+--------------------------------------+------------------------------------+----------+-------+----------------+
```

### Second run (idempotency)

```
Schema pronto em 'devlife_legacy'.
Dono dos dados de aprendizado existentes: Gustavo Silva Brandassi dos Santos (11111111-1111-1111-1111-111111111111)
  progress           linhas antes: 3      depois: 3      atribuídas ao dono: 0
  timeline_events    linhas antes: 3      depois: 3      atribuídas ao dono: 0
  exercise_attempts  linhas antes: 2      depois: 2      atribuídas ao dono: 0
  review_schedule    linhas antes: 1      depois: 1      atribuídas ao dono: 0
  review_history     linhas antes: 2      depois: 2      atribuídas ao dono: 0
  mastery            linhas antes: 1      depois: 1      atribuídas ao dono: 0
  xp_history         linhas antes: 1      depois: 1      atribuídas ao dono: 0
  notes              linhas antes: 1      depois: 1      atribuídas ao dono: 0
Linhas preservadas: sim
Dispositivos registrados a partir das sessões: 0

✓ Migração concluída.
```

### `user_id` exists and is enforced in all learning tables

```
+-------------------+-------------+-------------+-------------+-----+---------------------+------------------------+
| TABLE_NAME        | COLUMN_NAME | COLUMN_TYPE | IS_NULLABLE | pos | primary_key         | fk_to_users            |
+-------------------+-------------+-------------+-------------+-----+---------------------+------------------------+
| exercise_attempts | user_id     | char(36)    | NO          |   1 | user_id,exercise_id | fk_attempts_user       |
| mastery           | user_id     | char(36)    | NO          |   1 | user_id,concept_id  | fk_mastery_user        |
| notes             | user_id     | char(36)    | NO          |   1 | user_id,concept_id  | fk_notes_user          |
| progress          | user_id     | char(36)    | NO          |   1 | user_id,concept_id  | fk_progress_user       |
| review_history    | user_id     | char(36)    | NO          |   1 | id                  | fk_review_history_user |
| review_schedule   | user_id     | char(36)    | NO          |   1 | user_id,concept_id  | fk_schedule_user       |
| timeline_events   | user_id     | char(36)    | NO          |   1 | id                  | fk_timeline_user       |
| xp_history        | user_id     | char(36)    | NO          |   1 | user_id,exercise_id | fk_xp_user             |
+-------------------+-------------+-------------+-------------+-----+---------------------+------------------------+
ERROR 1452 (23000) at line 1: Cannot add or update a child row: a foreign key constraint fails (`devlife_legacy`.`notes`, CONSTRAINT `fk_notes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`))
```

`INSERT ... user_id = NULL` → `ERROR 1048: Column 'user_id' cannot be null`; `INSERT ... user_id = <unknown>` → `ERROR 1452: ... foreign key constraint fails`.

### Foreign keys

```
+-------------------+----------------------------+--------------------+-----------------+--------------------+-------------+
| TABLE_NAME        | CONSTRAINT_NAME            | cols               | ref_table       | ref_cols           | DELETE_RULE |
+-------------------+----------------------------+--------------------+-----------------+--------------------+-------------+
| auth_sessions     | fk_sessions_device         | user_id,device_id  | devices         | owner_user_id,id   | NO ACTION   |
| auth_sessions     | fk_sessions_user           | user_id            | users           | id                 | NO ACTION   |
| conflict_records  | fk_conflicts_user          | user_id            | users           | id                 | NO ACTION   |
| devices           | fk_devices_owner           | owner_user_id      | users           | id                 | NO ACTION   |
| exercise_attempts | fk_attempts_user           | user_id            | users           | id                 | NO ACTION   |
| mastery           | fk_mastery_user            | user_id            | users           | id                 | NO ACTION   |
| notes             | fk_notes_user              | user_id            | users           | id                 | NO ACTION   |
| progress          | fk_progress_user           | user_id            | users           | id                 | NO ACTION   |
| review_history    | fk_review_history_schedule | user_id,concept_id | review_schedule | user_id,concept_id | CASCADE     |
| review_history    | fk_review_history_user     | user_id            | users           | id                 | NO ACTION   |
| review_schedule   | fk_schedule_user           | user_id            | users           | id                 | NO ACTION   |
| sync_events       | fk_sync_events_user        | user_id            | users           | id                 | NO ACTION   |
| timeline_events   | fk_timeline_user           | user_id            | users           | id                 | NO ACTION   |
| xp_history        | fk_xp_user                 | user_id            | users           | id                 | NO ACTION   |
+-------------------+----------------------------+--------------------+-----------------+--------------------+-------------+
```

### Indexes

```
+-------------------+--------------------------------+--------+--------------------------------+
| TABLE_NAME        | INDEX_NAME                     | uniq   | cols                           |
+-------------------+--------------------------------+--------+--------------------------------+
| auth_sessions     | ix_sessions_device             |        | device_id                      |
| auth_sessions     | ix_sessions_expires            |        | expires_at                     |
| auth_sessions     | ix_sessions_owner_device       |        | user_id,device_id              |
| auth_sessions     | ix_sessions_user               |        | user_id                        |
| auth_sessions     | PRIMARY                        | UNIQUE | id                             |
| auth_sessions     | uq_sessions_token              | UNIQUE | token_hash                     |
| conflict_records  | ix_conflicts_user_state        |        | user_id,state                  |
| conflict_records  | PRIMARY                        | UNIQUE | id                             |
| devices           | ix_devices_last_seen           |        | last_seen_at                   |
| devices           | PRIMARY                        | UNIQUE | owner_user_id,id               |
| exercise_attempts | ix_attempts_user_concept       |        | user_id,concept_id             |
| exercise_attempts | PRIMARY                        | UNIQUE | user_id,exercise_id            |
| mastery           | PRIMARY                        | UNIQUE | user_id,concept_id             |
| notes             | PRIMARY                        | UNIQUE | user_id,concept_id             |
| progress          | PRIMARY                        | UNIQUE | user_id,concept_id             |
| review_history    | ix_review_history_user_concept |        | user_id,concept_id,reviewed_at |
| review_history    | PRIMARY                        | UNIQUE | id                             |
| review_schedule   | PRIMARY                        | UNIQUE | user_id,concept_id             |
| sync_events       | ix_sync_events_device          |        | device_id                      |
| sync_events       | ix_sync_events_user_time       |        | user_id,created_at             |
| sync_events       | PRIMARY                        | UNIQUE | id                             |
| timeline_events   | ix_timeline_user_occurred      |        | user_id,occurred_at            |
| timeline_events   | PRIMARY                        | UNIQUE | id                             |
| timeline_events   | uq_timeline_user_concept_event | UNIQUE | user_id,concept_id,event_type  |
| xp_history        | ix_xp_user_awarded             |        | user_id,awarded_at             |
| xp_history        | PRIMARY                        | UNIQUE | user_id,exercise_id            |
+-------------------+--------------------------------+--------+--------------------------------+
```

### Final schema of the core tables

```sql
CREATE TABLE `users` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `first_name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ACTIVE',
  `bootstrap_slot` tinyint DEFAULT NULL,
  `created_by` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `last_login_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_bootstrap` (`bootstrap_slot`),
  KEY `ix_users_role_status` (`role`,`status`),
  CONSTRAINT `chk_users_role` CHECK ((`role` in (_utf8mb4'ADMIN',_utf8mb4'STUDENT'))),
  CONSTRAINT `chk_users_status` CHECK ((`status` in (_utf8mb4'ACTIVE',_utf8mb4'DISABLED')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

CREATE TABLE `auth_sessions` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_agent` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `remember` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL,
  `last_seen_at` datetime(3) NOT NULL,
  `expires_at` datetime(3) NOT NULL,
  `revoked_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sessions_token` (`token_hash`),
  KEY `ix_sessions_user` (`user_id`),
  KEY `ix_sessions_device` (`device_id`),
  KEY `ix_sessions_expires` (`expires_at`),
  KEY `ix_sessions_owner_device` (`user_id`,`device_id`),
  CONSTRAINT `fk_sessions_device` FOREIGN KEY (`user_id`, `device_id`) REFERENCES `devices` (`owner_user_id`, `id`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

CREATE TABLE `devices` (
  `owner_user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `user_agent` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `first_seen_at` datetime(3) NOT NULL,
  `last_seen_at` datetime(3) NOT NULL,
  `revoked_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`owner_user_id`,`id`),
  KEY `ix_devices_last_seen` (`last_seen_at`),
  CONSTRAINT `fk_devices_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

CREATE TABLE `sync_events` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `session_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `operation` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `section` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `records` int NOT NULL DEFAULT '0',
  `detail` varchar(190) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_sync_events_user_time` (`user_id`,`created_at`),
  KEY `ix_sync_events_device` (`device_id`),
  CONSTRAINT `fk_sync_events_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci

CREATE TABLE `conflict_records` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `device_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `state` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'DETECTED',
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_conflicts_user_state` (`user_id`,`state`),
  CONSTRAINT `fk_conflicts_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `chk_conflicts_state` CHECK ((`state` in (_utf8mb4'DETECTED',_utf8mb4'RESOLVED',_utf8mb4'DISMISSED')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
```

## 6. Health audit (real responses)

`GET /api/health` (anonymous):

```json
{
    "status": "UP",
    "database": "UP",
    "authentication": "UP",
    "sync": "UP",
    "deviceRegistry": "UP",
    "platformServices": "UP",
    "timestamp": "2026-11-12T14:52:22.929544039Z",
    "mode": "hybrid",
    "provider": "mysql",
    "accounts": true
}
```

`GET /api/platform/health` (ADMIN):

```json
{
  "bridge": "UP",
  "database": "UP",
  "authentication": "UP",
  "sync": "UP",
  "deviceRegistry": "UP",
  "platformServices": "UP",
  "devices": 8,
  "activeDevices": 3,
  "users": 3,
  "activeSessions": 8,
  "ownedUsers": 2,
  "ownedDevices": 8,
  "ownedSessions": 8,
  "timestamp": "2026-11-12T14:52:23.091019138Z",
  "components": {
    "database": {
      "status": "UP",
      "since": "2026-11-12T14:51:30.639480709Z",
      "failures": 0,
      "recoveries": 0
    },
    "authentication": {
      "status": "UP",
      "since": "2026-11-12T14:51:30.863280370Z",
      "failures": 0,
      "recoveries": 0
    },
    "sync": {
      "status": "UP",
      "since": "2026-11-12T14:51:30.947087156Z",
      "failures": 0,
      "recoveries": 0
    },
    "deviceRegistry": {
      "status": "UP",
      "since": "2026-11-12T14:51:30.921065554Z",
      "failures": 0,
      "recoveries": 0
    }
  },
  "runtime": {
    "startedAt": "2026-11-12T14:51:29.203866888Z",
    "uptimeSeconds": 53,
    "checkIntervalSeconds": 5,
    "checks": 11,
    "lastCheckAt": "2026-11-12T14:52:21.949218197Z",
    "failures": 0,
    "recoveries": 0,
    "retries": 0,
    "reconnections": 0
  },
  "pool": {
    "state": "UP",
    "active": 0,
    "idle": 2,
    "total": 2,
    "waiting": 0,
    "maximum": 10
  }
}
```

`GET /api/platform/ownership` (ADMIN; abbreviated, the full response lists every user, device and the latest 20 sync events):

```json
{
  "totals": {
    "ownedUsers": 2,
    "ownedDevices": 8,
    "ownedSessions": 8
  },
  "users": [
    {
      "userId": "11111111-1111-1111-1111-111111111111",
      "username": "gustavo",
      "name": "Gustavo Silva Brandassi dos Santos",
      "role": "ADMIN",
      "status": "ACTIVE",
      "bootstrap": true,
      "devices": 4,
      "sessions": 5,
      "records": 14,
      "lastSyncAt": "2026-11-12T14:52:01.656Z"
    },
    {
      "userId": "22222222-2222-2222-2222-222222222222",
      "username": "ana.teste",
      "name": "Ana Teste",
      "role": "STUDENT",
      "status": "ACTIVE",
      "bootstrap": false,
      "devices": 3,
      "sessions": 3,
      "records": 2,
      "lastSyncAt": "2026-11-12T14:52:00.610Z"
    }
  ],
  "devices": [
    {
      "deviceId": "dev_audit_h",
      "ownerUserId": "11111111-1111-1111-1111-111111111111",
      "ownerUsername": "gustavo",
      "name": "Audit Health",
      "userAgent": "curl/8.18.0",
      "firstSeenAt": "2026-11-12T14:52:16.893Z",
      "lastSeenAt": "2026-11-12T14:52:16.893Z",
      "revoked": false,
      "openSessions": 1
    },
    {
      "deviceId": "dev_audit_b2",
      "ownerUserId": "f99daf06-37b3-44cb-a262-a089b9d93fd7",
      "ownerUsername": "bruno.audit2",
      "name": "Audit Bruno",
      "userAgent": "curl/8.18.0",
      "firstSeenAt": "2026-11-12T14:52:04.197Z",
      "lastSeenAt": "2026-11-12T14:52:04.197Z",
      "revoked": false,
      "openSessions": 0
    }
  ],
  "recentSyncEvents": [
    {
      "userId": "11111111-1111-1111-1111-111111111111",
      "username": "gustavo",
      "deviceId": "dev_audit_g",
      "sessionId": "88f0c338-29a7-440f-8d49-e205bb0da137",
      "operation": "push",
      "section": "snapshot",
      "status": "success",
      "records": 12,
      "detail": null,
      "at": "2026-11-12T14:52:01.656Z"
    }
  ]
}
```

Outage and recovery in `logs/runtime.log`:

```
2026-11-12T14:51:30.951Z INFO  bridge   platform-health      plataforma UNKNOWN -> UP
2026-11-12T14:53:07.283Z ERROR bridge   database-down        MySQL indisponível [CONNECTION_REFUSED]: Connection refused by 127.0.0.1:3399
2026-11-12T14:53:07.287Z WARN  bridge   platform-health      plataforma UP -> DOWN
2026-11-12T14:53:08.293Z WARN  bridge   database-retry       tentativa 1 falhou [CONNECTION_REFUSED]; próxima em 2s (total de tentativas 1)
2026-11-12T14:53:10.296Z WARN  bridge   database-retry       tentativa 2 falhou [CONNECTION_REFUSED]; próxima em 3s (total de tentativas 2)
2026-11-12T14:53:13.298Z WARN  bridge   database-retry       tentativa 3 falhou [CONNECTION_REFUSED]; próxima em 5s (total de tentativas 3)
2026-11-12T14:53:18.323Z INFO  bridge   database-reconnected MySQL voltou após 11s (3 tentativas no total); pool renovado
2026-11-12T14:53:21.805Z INFO  bridge   authentication-recovered a autenticação voltou
2026-11-12T14:53:21.829Z INFO  bridge   platform-health      plataforma DOWN -> UP (recuperada)
```

Conflict record through the Java code:

```
OPENED  ConflictRecord[id=1, userId=11111111-1111-1111-1111-111111111111, deviceId=dev_audit_g, createdAt=2026-11-12T14:52:43.499, state=DETECTED]
LISTED  [ConflictRecord[id=1, userId=11111111-1111-1111-1111-111111111111, deviceId=dev_audit_g, createdAt=2026-11-12T14:52:43.499, state=DETECTED]]
OTHER USER SEES  []
UNKNOWN USER REJECTED  StorageException: Cannot add or update a child row: a foreign key constraint f
```

## 7. UI and responsive audit

Screenshots (taken in the browser): Login, Platform, Platform health (Runtime card), Ownership, Devices, Users, Roles, System Analytics. Document overflow (`scrollWidth > clientWidth`) and elements past the viewport edge were measured at **1440, 1100, 820, 560, 390 and 320 px**:

| Page | 1440 | 1100 | 820 | 560 | 390 | 320 |
|---|---|---|---|---|---|---|
| Login | ok | ok | ok | ok | ok | ok |
| Platform (incl. Runtime card) | ok | ok | ok | ok | ok | ok |
| Ownership | ok | ok | ok | ok | ok | ok |
| Devices | ok | ok | ok | ok | ok | ok |
| Users | ok | ok | ok | ok | ok | ok |
| Roles | ok | ok | ok | ok | ok | ok |
| System Analytics | ok | ok | ok | ok | ok | ok |
| Recovery | ok | ok | ok | ok | ok | ok |
| Sync | ok | ok | ok | ok | ok | ok* |

\* At 320 px the Sync history **table** is wider than the viewport inside its own `overflow:auto` container (intended internal scroll); the page itself does not scroll horizontally.

## 8. Fresh-machine proof

Brand-new empty database, `target/` and `logs/` deleted, then `npm run devlife` (frontend on 5199 because 5173 was already running a development server of its own; the launcher reuses a DevLife frontend it finds on its port):

```

DevLife Runtime  (all)

[1/8] Validando ambiente

------------------------------------------------

Verificando ambiente...

✓ DEVLIFE_MYSQL_HOST
✓ DEVLIFE_MYSQL_PORT
✓ DEVLIFE_MYSQL_DATABASE
✓ DEVLIFE_MYSQL_USER
✓ DEVLIFE_MYSQL_PASSWORD

------------------------------------------------

  Verificando o build da ponte...
  ! target/classes não existe.
  Executando mvn compile automaticamente...

  Compilando fontes Java...
  43 arquivos detectados

  Ainda compilando...

  Aguardando Maven...

  Build em andamento.
  Isso é normal após alterações de dependências.
  ✓ Build da ponte concluído (17s)

  Resolvendo dependências Java...

  Ainda resolvendo...
  ✓ Dependências da ponte prontas (8s)

  Resolved Classpath
    ✓ /home/brandassi/DevLifeLearningHub/devlife-learning-hub/target/classes
    ✓ /home/brandassi/.m2/repository/com/fasterxml/jackson/core/jackson-databind/2.22.4/jackson-databind-2.22.4.jar
    ✓ /home/brandassi/.m2/repository/com/fasterxml/jackson/core/jackson-annotations/2.22/jackson-annotations-2.22.jar
    ✓ /home/brandassi/.m2/repository/com/fasterxml/jackson/core/jackson-core/2.22.4/jackson-core-2.22.4.jar
    ✓ /home/brandassi/.m2/repository/com/mysql/mysql-connector-j/9.7.0/mysql-connector-j-9.7.0.jar
    ✓ /home/brandassi/.m2/repository/com/google/protobuf/protobuf-java/4.31.1/protobuf-java-4.31.1.jar
    ✓ /home/brandassi/.m2/repository/com/zaxxer/HikariCP/6.3.0/HikariCP-6.3.0.jar
    ✓ /home/brandassi/.m2/repository/org/slf4j/slf4j-api/2.0.17/slf4j-api-2.0.17.jar
    ✓ /home/brandassi/.m2/repository/org/slf4j/slf4j-simple/2.0.17/slf4j-simple-2.0.17.jar
    ✓ /home/brandassi/.m2/repository/at/favre/lib/bcrypt/0.10.2/bcrypt-0.10.2.jar
    ✓ /home/brandassi/.m2/repository/at/favre/lib/bytes/1.5.0/bytes-1.5.0.jar
  ✓ Classes da ponte carregam  PreflightRunner, StorageServerRunner, RuntimeMonitor, OwnershipMigration
  ✓ Ambiente validado  node 22.22.1, java 25, /tmp/dl-env/.env

[2/8] Validando MySQL
  ! O banco 'devlife' está vazio: é uma instalação nova, sem dados a perder. Instalando o schema pela primeira vez...

  Aplicando o schema e a propriedade dos dados...
  ✓ Schema instalado  banco novo
  ✓ Modo de armazenamento validado  storage.mode=hybrid
  ✓ Acesso ao MySQL validado  devlife@127.0.0.1:3399/devlife

[3/8] Validando schema
  ✓ Tabelas obrigatórias validadas  14 tabelas presentes
  ✓ Schema de autenticação validado  users, auth_sessions e devices conferem com o schema esperado
  ✓ Propriedade dos dados validada  todos os dados de aprendizado pertencem a um usuário

[4/8] Iniciando Java Bridge

  Aguardando ponte Java...
  ✓ Pool MySQL inicializado
  ✓ Watchdog inicializado
  ✓ Bridge pronta
  ✓ Java Bridge iniciada  http://127.0.0.1:8787 (pid 119256)

[5/8] Verificando APIs
  ✓ API de autenticação validada  primeiro administrador ainda por criar
  ✓ GET /api/health responde  status UP

[6/8] Inicializando Sync
  ✓ Sync inicializado

[7/8] Inicializando Device Registry
  ✓ Device Registry inicializado
  ✓ Serviços da plataforma inicializados

[8/8] Iniciando Frontend

  Aguardando frontend...
  ✓ Frontend iniciado  porta 5199

  Aguardando Vite...
  ✓ Frontend pronto  http://localhost:5199 (pid 119315)
  ✓ Saúde da plataforma verificada  GET /api/health → UP
  ✓ Login disponível  http://localhost:5199/login

------------------------------------------------

DevLife Runtime

------------------------------------------------

MySQL .............. OK
Auth Tables ........ OK
Ownership .......... OK
Authentication ..... OK
Java Bridge ........ OK
Sync Engine ........ OK
Device Registry .... OK
Platform Services .. OK
Frontend ........... OK

------------------------------------------------

DevLife Ready

http://localhost:5199

------------------------------------------------

Acompanhando a plataforma. Pressione Ctrl+C para parar.


Encerrando o DevLife…
```

Then, on that new platform: bootstrap available → created *Gustavo Silva Brandassi dos Santos* (ADMIN, `bootstrap_slot=1`, first device registered) → bootstrap closed → `GET /api/health` all `UP`.

## 9. Approval

Runtime: stable and self-healing (build, classpath, class loading, new database). Ownership: every Sprint 22 feature verified, one regression (Sprint 21.5 health contract) found and fixed. Not covered: a real MySQL on 3306 and real learner data (run `mysqldump` and `npm run devlife:migrate` there first), automated browser tests (the browser checks were run by hand), and multi-device behaviour itself (Sprint 23).
