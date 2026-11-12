# DevLife Runtime (Sprint 21.5)

One command validates the platform, starts it, checks it is healthy and only then says it is ready.

```
npm run devlife            # everything: MySQL checks, bridge, accounts, frontend
npm run devlife:backend    # the same without the frontend
npm run devlife:frontend   # only the frontend (the login page then says the service is unavailable)
npm run devlife:status     # what is running now; starts nothing; exit 1 when something is not OK
npm run devlife:doctor     # bridge PID, port, listening, health, database, state; exit 1 unless HEALTHY (--fix kills a stuck bridge)
npm run devlife:migrate    # installs the database schema (the fix for "Migration Required")
```

Run them from the project root (`devlife-learning-hub/`). Requirements: Node 18+, Java (the version in `pom.xml`), Maven, a reachable MySQL. The first run compiles the bridge and installs the frontend dependencies.

## 0. Configuration: `~/.config/devlife/.env` (Sprint 22)

The runtime loads this file automatically (`KEY=value` lines, `#` comments, optional quotes; a variable already in the environment wins over the file). It is outside the repository, so the password is never committed:

```
DEVLIFE_MYSQL_HOST=127.0.0.1
DEVLIFE_MYSQL_PORT=3306
DEVLIFE_MYSQL_DATABASE=devlife
DEVLIFE_MYSQL_USER=devlife
DEVLIFE_MYSQL_PASSWORD=<your password>
```

All five are **required**. Before anything else the launcher shows each one (`✓` found / `✗` missing) and stops if one is missing, saying what failed, why and how to fix it. The bridge reads the same file when started on its own (`mvn exec:java`). `DEVLIFE_ENV_FILE` points to another file (tests).

All runtime messages are in Portuguese, and each error says **O que falhou / Por quê / Como corrigir** (MySQL offline → `sudo service mysql start`; missing tables, invalid authentication schema or missing ownership → `npm run devlife:migrate`; bridge failure → `logs/runtime.log`).

**The Java build is self-healing (Sprint 22.1).** The launcher does not trust a timestamp: it compares every `src/main/java/**/*.java` with its `.class` in `target/classes`. A missing `target/classes`, a missing required class (`PreflightRunner was not compiled.`), a source newer than its class, or a missing resource runs `mvn compile` by itself. The classpath is resolved **once** and printed (`Resolved Classpath`); the same one runs PreflightRunner, the bridge and the migration. After building, the launcher asks the JVM to load PreflightRunner, StorageServerRunner, RuntimeMonitor and OwnershipMigration; if one does not load it runs `mvn clean compile` once and checks again, and if that fails it shows *Requested Class*, *Classpath Used* and *target/classes Status* instead of a bare `ClassNotFoundException`. A **new** database (none of the DevLife tables) gets the schema installed automatically; an existing one is never migrated without you (`npm run devlife:migrate`). Details and the audit are in [audit-sprint-22.1.md](./audit-sprint-22.1.md).

Startup shows its stage: `[1/8] Validando ambiente`, `[2/8] Validando MySQL`, `[3/8] Validando schema`, `[4/8] Iniciando Java Bridge`, `[5/8] Verificando APIs`, `[6/8] Inicializando Sync`, `[7/8] Inicializando Device Registry`, `[8/8] Iniciando Frontend` (7 stages without the frontend, 2 with only the frontend). Long operations (Maven compile, dependency resolution, `npm install`, waiting for the bridge or Vite, the migration) report progress every 5 seconds (`DEVLIFE_PROGRESS_MS`) with the elapsed time and a different hint each time, e.g. `Ainda compilando... (10s) / 43 arquivos-fonte detectados.`, then `✓ Build da ponte concluído (17s)`.

## 1. Architecture

```
npm run devlife  ──►  runtime/devlife.mjs  (launcher: Node, no dependencies)
                        │  validates, starts, supervises, writes logs/runtime.log
                        ├─ java …PreflightRunner ─► MySQL        (read-only checks, same driver/URL as the bridge)
                        ├─ java …StorageServerRunner (the bridge, :8787)
                        │     ├─ ConnectionPool   HikariCP, one pool for storage and accounts
                        │     ├─ RuntimeMonitor   the watchdog (every 5 s)
                        │     ├─ GET /api/health            public
                        │     └─ GET /api/platform/health   ADMIN
                        └─ npm run dev (frontend, :5173)
                              ├─ platform/runtime/healthMonitor.ts   polls /api/health every 30 s
                              ├─ login page: unavailable banner + Retry
                              └─ Platform page: Runtime Status Card (ADMIN)
```

Java: `com.devlife.runtime` (`Preflight`, `PreflightRunner`, `RuntimeMonitor`, `RuntimeLog`) and `com.devlife.persistence.ConnectionPool`. The authentication classes of Sprint 21 (`AuthService`, `AuthStore`, `Role`, `Permission`) are reused; their rules, the bootstrap administrator flow, experience modes and ownership are unchanged. `AuthStore` and `MySqlStorageProvider` now take their connections from the shared pool instead of opening one per call.

## 2. Startup flow

```
Validate environment (Node, Java, Maven, ports, build)
  → Validate MySQL access            host, port, user, password, database
  → Validate required tables         progress, timeline_events, exercise_attempts, review_schedule,
                                     review_history, mastery, xp_history, notes, users, auth_sessions
  → Validate authentication schema   columns and unique keys of users / auth_sessions / devices
  → Validate ownership               user_id required on every learning table, migration 2 recorded (docs/ownership.md)
  → Start Java Bridge → wait for /api/health
  → Validate authentication API      GET /api/auth/bootstrap reads the users table
  → Initialize sync layer · device registry · platform services   (the bridge's first watchdog pass)
  → Start frontend
  → Verify GET /api/health = UP, and the login page answers
  → DevLife Ready
```

The first failing step stops the startup, prints the reason and what to verify, stops what it started, exits 1 and logs the reason. A missing table prints **Migration Required** (run `npm run devlife:migrate`). If the bridge or the frontend is already running on its port it is reused; anything else on those ports is a failure that says so.

The logical table names of the sprint `timeline` and `reviews` are `timeline_events` and `review_history` in `db/schema.sql`.

## 3. Health API

`GET /api/health` (public, always answers, even with MySQL down — it reports what the watchdog last saw):

```json
{ "status": "UP", "database": "UP", "authentication": "UP", "sync": "UP", "deviceRegistry": "UP",
  "platformServices": "UP", "timestamp": "2026-11-12T13:01:08.396Z", "mode": "hybrid", "provider": "mysql", "accounts": true }
```

With MySQL down: `status`, `database`, `authentication`, `sync` and `deviceRegistry` are `DOWN` and `error.code` says why (`CONNECTION_REFUSED`). Anonymous callers never get hosts, database names or messages; administrators additionally get `details` and `error.message`.

`GET /api/platform/health` (**ADMIN**, permission `platform:view`; students get 403, anonymous 401): the same states plus `bridge`, `devices`, `activeDevices`, `users`, `activeSessions`, per-component `since`/`failures`/`recoveries`/`detail`, the watchdog's `runtime` counters (`failures`, `recoveries`, `retries`, `reconnections`, `checks`, `uptimeSeconds`) and the connection `pool`.

The device registry is the set of devices that signed in (`auth_sessions.device_id`); "sync" is the learner storage (`StorageProvider.health()`, which also needs every table).

## 4. Connection pool

HikariCP, one pool (`devlife-pool`) for storage and accounts:

| setting | value |
|---|---|
| minimumIdle | 2 |
| maximumPoolSize | 10 |
| connectionTimeout | 30000 |
| idleTimeout | 300000 |
| maxLifetime | 1800000 |

`initializationFailTimeout=-1`, so the bridge starts and answers while MySQL is down. Pool logging goes through `slf4j-simple` at `error` level only (`simplelogger.properties`); the platform's own story is in `logs/runtime.log`.

## 5. Reconnection strategy

1. A request that cannot get a connection because MySQL is unreachable (refused, timed out, rejected credentials, missing database) marks the pool **DOWN**. While DOWN, requests fail at once with 503 (no 30 s wait each) and the browser keeps working on its local copy.
2. The watchdog probes MySQL directly (bypassing the pool) after 1, 2, 3, then every 5 seconds.
3. The first successful probe soft-evicts the stale connections, marks the pool **UP**, counts a reconnection and logs `database-reconnected`. The next request just works. No restart.

A busy pool (timeout waiting for a connection) is not an outage and does not trip step 1.

## 6. Watchdog

`RuntimeMonitor` checks every 5 s: database (probe), authentication (users and sessions answer), sync (learner storage and tables), device registry. It tracks failures, recoveries, retries and reconnections and logs every transition. The launcher supervises too: it prints the transitions it sees, and restarts the bridge or frontend if the process dies (giving up after 5 restarts in 10 minutes).

## 6.1 Frontend

- **Health poller** (`platform/runtime/healthMonitor.ts`): `GET /api/health` every 30 s (every 5 s while the server is unreachable or reports DOWN), plus on tab focus and when the network returns. Started on the login page and in the app.
- **Toasts** (`notify.ts`): *Server connection lost. / Attempting reconnection...* and *Connection restored.* for everyone; *Runtime Ready*, *Database Unavailable*, *Database Reconnected*, *Authentication Recovered* for administrators only.
- **Login resilience**: the page draws without waiting on the server. When the service cannot take a sign-in it shows *DevLife service is currently unavailable. Attempting reconnection...* with a **Retry** button, and recovers by itself when the poller sees the service again.
- **Session resilience**: an outage never signs anybody out. A 503/network failure keeps the token. When the service is back, the session is revalidated with the server (`revalidateSession`; on the login page, `restoreSession` and reload into the app). Only a 401 from the server ends a session.
- **Runtime Status Card** (`Plataforma`, ADMIN): Bridge, Database, Authentication, Sync, Devices, Sessions as Healthy / Warning / Error, from `GET /api/platform/health`.

## 6.2 Bridge lifecycle: "process alive, HTTP dead" (Sprint 22.3)

**Who hosts port 8787:** the JDK `com.sun.net.httpserver.HttpServer` inside `StorageApiServer`, created by `StorageServerRunner`. Its single non-daemon `HTTP-Dispatcher` thread accepts connections and hands each request to an executor.

**Root cause (reproduced).** The executor was `Executors.newFixedThreadPool(4)` and every handler read the request body (`readBody`) with no timeout, *before* taking any other step, even for anonymous `/api/auth/*` requests. Four connections that send headers with `Content-Length: 100` and then 1 byte park all four workers on a socket read forever. The JVM stays alive, the dispatcher keeps accepting TCP connections (the port is LISTEN, `curl` connects) and nothing ever answers, including `/api/health`. `RuntimeMonitor` uses its own daemon threads and kept reporting UP. Stack of a parked worker (`jstack`):

```
"pool-2-thread-1" java.lang.Thread.State: RUNNABLE
	at sun.nio.ch.SocketChannelImpl.read(SocketChannelImpl.java:...)
	at sun.net.httpserver.Request$ReadStream.read(Request.java:...)
	at sun.net.httpserver.FixedLengthInputStream.readImpl(FixedLengthInputStream.java:...)
	at java.io.InputStream.readNBytes(InputStream.java:...)
	at com.devlife.persistence.StorageApiServer.readBody(StorageApiServer.java:362)
	at com.devlife.persistence.StorageApiServer.routeAuth(StorageApiServer.java:206)
	at com.devlife.persistence.StorageApiServer.route(StorageApiServer.java:141)
	at com.devlife.persistence.StorageApiServer.handle(StorageApiServer.java:121)
```

A second mechanism was induced to prove the watchdog covers dispatcher death too (closing the dispatcher's selector: JVM alive, port LISTEN, no answers, nothing logged).

**Answers.** (1) `HttpServer` in `StorageApiServer`. (2) Yes: a dead or wedged dispatcher, or exhausted workers, leaves the JVM up. (3) Yes: `RuntimeMonitor` does not depend on HTTP; that is why `BridgeWatchdog` probes the HTTP layer itself. (4) Not found: `stop()` only runs from the shutdown hook and the new `restart()`; a plain `stop(0)` made the JVM exit. (5) Not after startup: the bind happens once in `start()`. (6) Yes, see (2); an `Error` in a worker does not kill the dispatcher (the JDK catches `Throwable` around `execute`).

**Fix.**
- `StorageApiServer`: one virtual thread per request (no pool to exhaust), the body is read **before** a database slot is taken, a per-request deadline closes stuck exchanges (30 s), `sun.net.httpserver.maxReqTime=20` closes stalled uploads, bodies are limited (64 KB for `/api/auth|users|platform`; larger section bodies only with an `Authorization` header, 4 at a time), at most 32 requests use the database at once (2 s wait, then 503), `/api/health` never waits for a slot. `restart()` rebuilds the `HttpServer`; `stopServer()` is bounded to 3 s.
- `BridgeWatchdog` (new, in the bridge JVM): every 15 s it logs `bridge-probe pid= porta= escutando=SIM/NÃO health=SIM/NÃO`. A failed probe logs `BRIDGE PARTIAL FAILURE`. After 30 s of failures it **restarts the HTTP server**; if that does not bring `/api/health` back within 30 s (or the restart hangs) it logs `bridge-terminate` and halts the JVM with **exit code 70**. An uncaught exception in any thread is logged to `runtime.log` with its stack, and the death of `HTTP-Dispatcher` skips straight to recovery.
- `StorageServerRunner`: the main thread blocks on a latch, so the JVM lifetime no longer depends on the HTTP thread; the shutdown hook has an 8 s backstop (`halt`).
- Launcher (`runtime/devlife.mjs`): a bridge it owns that is alive but whose `/api/health` has been silent for 75 s is stopped and started again (counts toward the 5 restarts in 10 minutes); exit 70 is a normal exit and is restarted.
- `/api/platform/health` has a `bridgeProcess` object (pid, port, listening, httpReachable, consecutiveFailures, partialFailures, httpRestarts).

**Verified:** 200 stalled bodies no longer affect `/api/health` (3 ms) or real logins; closed dispatcher selector → `BRIDGE PARTIAL FAILURE` at 0/18/36 s, HTTP restarted at ~36 s, health 200 at ~61 s; restart that cannot fix it → `bridge-terminate` + exit 70 at ~67 s; a frozen JVM (`SIGSTOP`) → launcher restarts the bridge after 75 s; `devlife:doctor --fix` kills it and the launcher brings a new one.

### `npm run devlife:doctor`

```
PID                 193493  no ar há 1min 1s
Bridge Port         8788
Listening           SIM  pid 193493
Health Reachable    NÃO  GET /api/health: sem resposta em 4s
Database Reachable  SIM  (testado direto, sem passar pela ponte)
Runtime State       PARTIAL FAILURE
```

States: `HEALTHY`, `DEGRADED` (health answers, database DOWN), `PARTIAL FAILURE` (process alive, port accepts, health mute), `STARTING OR PORT NOT BOUND`, `PORT TAKEN` (not our bridge), `DOWN`. It only looks at the bridge that owns the configured port. `--fix` sends SIGTERM (SIGKILL after 8 s) to a bridge in `PARTIAL FAILURE`; it needs `ss` to be sure which process owns the port. Exit code 0 only when `HEALTHY`.

## 7. Runtime log

`logs/runtime.log` (rotated at 5 MB to `runtime.log.1`; `DEVLIFE_RUNTIME_LOG` changes the path), written by the launcher and the bridge in the same format. It never contains passwords or tokens.

```
2026-11-12T12:49:56.022Z INFO  launcher startup              npm run devlife (storage.mode=hybrid)
2026-11-12T12:50:08.580Z INFO  bridge   startup              bridge starting: StorageConfig[mode=hybrid, mysql=devlife@localhost:3399/devlife, …]
2026-11-12T12:50:10.317Z INFO  bridge   database-up          MySQL answered devlife@localhost:3399/devlife
2026-11-12T12:50:12.001Z INFO  bridge   platform-health      platform UNKNOWN -> UP
2026-11-12T12:44:03.062Z ERROR bridge   database-down        MySQL unavailable [CONNECTION_REFUSED]: Connection refused by localhost:3399
2026-11-12T12:44:03.062Z ERROR bridge   authentication-error authentication is unavailable: Waiting for MySQL
2026-11-12T12:44:04.074Z WARN  bridge   database-retry       attempt 1 failed [CONNECTION_REFUSED]; next in 2s (total retries 1)
2026-11-12T12:44:14.184Z INFO  bridge   database-reconnected MySQL is back after 11s (3 retries in total); pool refreshed
2026-11-12T12:44:14.296Z INFO  bridge   authentication-recovered authentication is available again
2026-11-12T12:44:14.318Z INFO  bridge   platform-health      platform DOWN -> UP (recovered)
2026-11-12T12:52:07.402Z INFO  launcher process-restarted    Java Bridge is back
2026-11-12T12:52:33.989Z INFO  launcher shutdown             stopping frontend bridge
```

Bridge watchdog (every 15 s, and on failure):

```
2026-11-12T16:50:21.470Z INFO  bridge   bridge-probe         pid=187973 porta=8791 escutando=SIM health=SIM (2 ms)
2026-11-12T16:50:36.472Z ERROR bridge   BRIDGE PARTIAL FAILURE pid=187973 porta=8791 escutando=SIM health=NÃO motivo=a porta aceita conexões mas ninguém responde (sem resposta em 3s) há 0s: o processo está vivo
2026-11-12T16:51:12.483Z WARN  bridge   http-restart         reiniciando o servidor HTTP em 127.0.0.1:8791
2026-11-12T16:51:27.498Z INFO  bridge   bridge-recovered     pid=187973 porta=8791 escutando=SIM health=SIM (voltou a responder em 5 ms depois de 3 falha(s))
2026-11-12T16:53:25.536Z ERROR bridge   bridge-terminate     o health continua mudo 32s depois de reiniciar o HTTP: encerrando a JVM (código 70) para o launcher subir a ponte de novo
2026-11-12T16:58:07.301Z ERROR launcher BRIDGE PARTIAL FAILURE processo vivo (pid 191885) mas /api/health mudo há 75s; o launcher vai derrubar e subir a ponte
```

Process output goes to `logs/bridge.log` and `logs/frontend.log`.

## 8. Settings

| variable | default |
|---|---|
| `DEVLIFE_MYSQL_HOST` / `_PORT` / `_DATABASE` / `_USER` / `_PASSWORD` | **required**, from the environment or `~/.config/devlife/.env` |
| `DEVLIFE_STORAGE_MODE` | `hybrid` in `config/storage.properties` (`local` cannot run accounts: the runtime says so) |
| `DEVLIFE_API_PORT` | 8787 |
| `DEVLIFE_FRONTEND_PORT` | 5173 (the canonical origin that holds the learner's data; other ports are for tests only) |
| `DEVLIFE_RUNTIME_LOG` | `logs/runtime.log` |
| `DEVLIFE_ENV_FILE` | `~/.config/devlife/.env` |
| `DEVLIFE_PROGRESS_MS` | 5000 (how often long operations report progress) |

## 9. Not in this sprint

No Docker, Redis, queues, Kubernetes, microservices, gateway, cloud, multi-device logic, new authentication rules, changes to the bootstrap flow, experience modes or ownership. This sprint only prepares Sprint 22 (ownership and multi-device): the device registry and session counts it will link to users are already watched and reported.
