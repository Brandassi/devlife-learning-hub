package com.devlife.persistence;

import com.devlife.auth.AuthApi;
import com.devlife.auth.AuthService;
import com.devlife.auth.OwnershipStore;
import com.devlife.auth.Permission;
import com.devlife.auth.Principal;
import com.devlife.runtime.BridgeWatchdog;
import com.devlife.runtime.RuntimeLog;
import com.devlife.runtime.RuntimeMonitor;
import com.devlife.events.LearningEventStore;
import com.devlife.governance.GovernanceStore;
import com.devlife.sync.SyncService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

// The bridge between the browser and the JDBC provider: the browser cannot
// speak JDBC, so it talks JSON over HTTP to this server, which runs on the
// learner's own machine and listens on the loopback address only.
//
//   GET  /api/health              always answers, even with MySQL down: the state of every part, as the watchdog saw it
//   GET  /api/snapshot            every section (the backup schema)
//   PUT  /api/snapshot            replaces every section, in one transaction
//   GET|PUT /api/{progress|timeline|reviews|practice|mastery|notes}
//   /api/auth, /api/users, /api/platform   accounts and sessions (com.devlife.auth.AuthApi)
//   POST /api/governance/inbox|audits/sync, /api/incidents/sync     the learner's own governance and War Room records
//        (the incident sync also carries the daily streak)
//   GET  /api/governance/inbox|audits/{userId}, /api/incidents/{userId}   the learner's own, or anybody's for leadership
//   GET  /api/platform/health     ADMIN: the same health, with the numbers, the pool and the watchdog's counters
//
// Only pages served from localhost may call it (CORS), and every learner-data
// endpoint needs a signed-in user: a session token in "Authorization: Bearer".
// A person pushing or pulling on purpose sends "X-DevLife-Sync-Intent: manual",
// which only an administrator may do; the automatic sync needs no such header.
// Health stays open, but only an administrator sees where the database is, and the
// platform health is for administrators only.
public final class StorageApiServer implements BridgeWatchdog.Http {

    private static final int MAX_BODY_BYTES = 16 * 1024 * 1024;
    private static final Pattern LOCAL_ORIGIN =
            Pattern.compile("^https?://(localhost|127\\.0\\.0\\.1|\\[::1])(:\\d+)?$");

    // How a session token becomes the person asking: the accounts (AuthService) in production; a test may bring its own,
    // to exercise the HTTP layer and its permission rules without a database.
    @FunctionalInterface
    public interface Authenticator {
        Principal authenticate(String token) throws StorageException;
    }

    private interface Loader {
        JsonNode load(StorageProvider provider, String userId) throws StorageException;
    }

    private interface Saver {
        void save(StorageProvider provider, String userId, JsonNode body) throws StorageException;
    }

    private record Section(Loader loader, Saver saver) {
    }

    private static final Map<String, Section> SECTIONS = Map.of(
            "progress", new Section(StorageProvider::loadProgress, StorageProvider::saveProgress),
            "timeline", new Section(StorageProvider::loadTimeline, StorageProvider::saveTimeline),
            "reviews", new Section(StorageProvider::loadReviews, StorageProvider::saveReviews),
            "practice", new Section(StorageProvider::loadExercises, StorageProvider::saveExercises),
            "mastery", new Section(StorageProvider::loadMastery, StorageProvider::saveMastery),
            "notes", new Section(StorageProvider::loadNotes, StorageProvider::saveNotes),
            "snapshot", new Section(StorageProvider::loadSnapshot, StorageProvider::saveSnapshot));

    private static final int MAX_AUTH_BODY_BYTES = 64 * 1024;
    // A push batch: at most SyncService.MAX_OPERATIONS operations.
    private static final int MAX_SYNC_BODY_BYTES = 2 * 1024 * 1024;
    // A batch of at most LearningEventStore.MAX_BATCH events of at most 4 KB each.
    private static final int MAX_EVENTS_BODY_BYTES = 1024 * 1024;
    // A governance sync: at most GovernanceStore.MAX_ITEMS records with a few short notes each.
    private static final int MAX_GOVERNANCE_BODY_BYTES = 256 * 1024;
    private static final Pattern USER_ID = Pattern.compile("^[A-Za-z0-9-]{1,36}$");
    // The body each request has already received, by request. NOT exchange.setAttribute: the JDK keeps those on the
    // HttpContext, which every request of "/api/" shares, so concurrent requests would read each other's bodies.
    private final Map<HttpExchange, byte[]> bodies = new java.util.concurrent.ConcurrentHashMap<>();
    static final int REQUEST_DEADLINE_SECONDS = 30;
    private static final int MAX_DATABASE_REQUESTS = 32;
    private static final int SLOT_WAIT_SECONDS = 2;

    static {
        // The JDK server's own guards, on before it is first used: a request must be fully received within
        // 20 s and a response sent within 60 s, or the connection is closed.
        System.setProperty("sun.net.httpserver.maxReqTime", "20");
        System.setProperty("sun.net.httpserver.maxRspTime", "60");
    }

    private final StorageConfig config;
    private final StorageProvider provider;
    private final RuntimeMonitor monitor;
    private final OwnershipStore ownership;
    // Sync model v3 (null without MySQL): the versioned records, the feed and the device state.
    private final SyncService sync;
    // The learning event store (null without MySQL).
    private final LearningEventStore events;
    // The governance and War Room records (null without MySQL).
    private final GovernanceStore governance;
    // Null when MySQL is not used (storage.mode=local): there are no accounts to check.
    private final AuthService auth;
    // Who is asking, for the endpoints that only need the session (null without accounts).
    private final Authenticator authenticator;
    private final ObjectMapper json = new ObjectMapper();
    private HttpServer server;
    // Where requests run. One cheap virtual thread per request: a few stalled clients can never take the
    // threads away from /api/health or from everybody else (the fixed pool of 4 it replaces could be starved
    // by four requests that never finished sending their body).
    private ExecutorService workers;
    // No request may hold a thread longer than this: the exchange is closed under it, which unblocks a read
    // that waits for a body that is never coming (a half-open connection, a vanished tunnel).
    private final ScheduledExecutorService deadlines = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "devlife-http-deadline");

        thread.setDaemon(true);
        return thread;
    });
    // Requests that touch MySQL, at most this many at once; the rest are told "busy" at once instead of
    // queueing behind a slow database. Health and CORS never wait for a slot.
    private final Semaphore databaseSlots = new Semaphore(MAX_DATABASE_REQUESTS);
    // Bodies larger than an account request, at most this many being received at once.
    private final Semaphore largeBodies = new Semaphore(4);
    private volatile long restarts;

    // Authentication problems worth a line in logs/runtime.log (an anonymous request is not one).
    private static final Set<StorageErrorCode> LOGGED_AUTH_ERRORS = EnumSet.of(
            StorageErrorCode.LOGIN_FAILED, StorageErrorCode.ACCOUNT_DISABLED, StorageErrorCode.TOO_MANY_ATTEMPTS,
            StorageErrorCode.SESSION_EXPIRED, StorageErrorCode.FORBIDDEN);

    public StorageApiServer(StorageConfig config, StorageProvider provider, AuthService auth, RuntimeMonitor monitor,
            OwnershipStore ownership, SyncService sync, LearningEventStore events, GovernanceStore governance) {
        this(config, provider, auth, auth == null ? null : auth::authenticate, monitor, ownership, sync, events, governance);
    }

    // Only the governance records and the endpoints that need nothing but a session answer with this one: the accounts,
    // the sync and the events stay off (there is no AuthService behind it).
    public StorageApiServer(StorageConfig config, StorageProvider provider, Authenticator authenticator, RuntimeMonitor monitor,
            OwnershipStore ownership, GovernanceStore governance) {
        this(config, provider, null, authenticator, monitor, ownership, null, null, governance);
    }

    private StorageApiServer(StorageConfig config, StorageProvider provider, AuthService auth, Authenticator authenticator,
            RuntimeMonitor monitor, OwnershipStore ownership, SyncService sync, LearningEventStore events,
            GovernanceStore governance) {
        this.sync = sync;
        this.events = events;
        this.governance = governance;
        this.config = config;
        this.provider = provider;
        this.auth = auth;
        this.authenticator = authenticator;
        this.monitor = monitor;
        this.ownership = ownership;
    }

    public void start() throws IOException {
        HttpServer created = HttpServer.create(new InetSocketAddress(StorageConfig.bindHost(), config.apiPort()), 0);

        workers = Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name("devlife-http-", 0).factory());
        created.createContext("/api/", this::handle);
        created.setExecutor(workers);
        created.start();
        server = created;
    }

    // Brings the HTTP layer back without restarting the JVM: the watchdog's first remedy.
    @Override
    public void restart() throws IOException {
        RuntimeLog.warn("http-restart", "reiniciando o servidor HTTP em 127.0.0.1:" + config.apiPort());
        stopServer();
        restarts++;
        start();
    }

    @Override
    public long restarts() {
        return restarts;
    }

    @Override
    public int port() {
        return config.apiPort();
    }

    // A server that is broken can fail or hang when asked to stop: it is asked on a thread of its own and given
    // 3 seconds, so neither the watchdog nor the shutdown can ever be held by it.
    private void stopServer() {
        HttpServer old = server;
        ExecutorService oldWorkers = workers;

        server = null;
        workers = null;

        if (old != null) {
            Thread stopper = new Thread(() -> old.stop(0), "devlife-http-stopper");

            stopper.setDaemon(true);
            stopper.start();

            try {
                stopper.join(3_000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }

            if (stopper.isAlive()) {
                RuntimeLog.error("http-stop-hung", "o servidor HTTP não parou em 3s; seguindo sem ele");
            }
        }

        if (oldWorkers != null) {
            oldWorkers.shutdownNow();
        }
    }

    public void stop() {
        stopServer();
        deadlines.shutdownNow();
    }

    private void handle(HttpExchange exchange) throws IOException {
        ScheduledFuture<?> deadline = deadlines.schedule(() -> expire(exchange), REQUEST_DEADLINE_SECONDS, TimeUnit.SECONDS);
        boolean slot = false;

        try {
            addCors(exchange);

            if (exchange.getRequestMethod().equals("OPTIONS")) {
                exchange.sendResponseHeaders(204, -1);
                return;
            }

            String path = exchange.getRequestURI().getPath();
            String method = exchange.getRequestMethod();

            // The body is received first, on a thread of its own (a virtual one): a client that stalls here holds
            // nothing but that thread, until the deadline closes it. No database slot is taken for it.
            if (method.equals("POST") || method.equals("PUT") || method.equals("PATCH")) {
                int limit = bodyLimit(path);

                if (limit <= MAX_AUTH_BODY_BYTES) {
                    bodies.put(exchange, receive(exchange, limit));
                } else if (bearerToken(exchange) != null) {
                    // A large body is only taken from somebody who says who they are (the session itself is checked
                    // right after), and only a few at a time: it is the one thing that costs memory.
                    boolean large = acquire(largeBodies);

                    try {
                        bodies.put(exchange, receive(exchange, limit));
                    } finally {
                        if (large) {
                            largeBodies.release();
                        }
                    }
                }
            }

            // Health answers without waiting for anything else: it must work precisely when the rest does not.
            if (!path.equals("/api/health")) {
                slot = acquireSlot();
            }

            route(exchange);
        } catch (StorageException e) {
            error(exchange, e);
        } catch (RuntimeException e) {
            error(exchange, new StorageException(StorageErrorCode.INTERNAL, String.valueOf(e.getMessage()), e));
        } finally {
            bodies.remove(exchange);
            deadline.cancel(false);

            if (slot) {
                databaseSlots.release();
            }

            exchange.close();
        }
    }

    // A request that overstayed: closing its exchange wakes whatever it is blocked on.
    private void expire(HttpExchange exchange) {
        RuntimeLog.warn("request-deadline", exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath() + " de "
                + exchange.getRemoteAddress() + " passou de " + REQUEST_DEADLINE_SECONDS + "s; conexão encerrada");
        exchange.close();
    }

    private boolean acquireSlot() throws StorageException {
        return acquire(databaseSlots);
    }

    private static boolean acquire(Semaphore semaphore) throws StorageException {
        try {
            if (semaphore.tryAcquire(SLOT_WAIT_SECONDS, TimeUnit.SECONDS)) {
                return true;
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }

        throw new StorageException(StorageErrorCode.DATABASE_UNAVAILABLE,
                "O DevLife está ocupado agora. Tente de novo em instantes.");
    }

    private void route(HttpExchange exchange) throws IOException, StorageException {
        String name = exchange.getRequestURI().getPath().substring("/api/".length());
        String method = exchange.getRequestMethod();

        if (name.equals("health")) {
            reply(exchange, 200, health(isAdministrator(exchange)));
            return;
        }

        if (name.equals("courses")) {
            if (!method.equals("GET")) {
                throw new StorageException(StorageErrorCode.NOT_FOUND, "Method " + method + " is not supported");
            }

            reply(exchange, 200, coursesCatalog());
            return;
        }

        if (AuthApi.handles(name)) {
            routeAuth(exchange, name, method);
            return;
        }

        if (name.startsWith("sync/")) {
            routeSync(exchange, name.substring("sync/".length()), method);
            return;
        }

        if (name.startsWith("events/")) {
            routeEvents(exchange, name.substring("events/".length()), method);
            return;
        }

        if (name.startsWith("governance/") || name.startsWith("incidents/")) {
            routeGovernance(exchange, name, method);
            return;
        }

        if (name.equals("exercises/attempts")) {
            routeExerciseAttempts(exchange, method);
            return;
        }

        Section section = SECTIONS.get(name);

        if (section == null) {
            throw new StorageException(StorageErrorCode.NOT_FOUND, "No such endpoint: /api/" + name);
        }

        // Every request runs as the user the session proves, and only ever touches that user's rows.
        Principal principal = authorize(exchange);
        String userId = principal == null ? null : principal.user().id();

        if (method.equals("GET")) {
            JsonNode data;

            try {
                data = section.loader().load(provider, userId);
            } catch (StorageException e) {
                auditManual(exchange, principal, "pull", name, "failed", 0, e.code().name());
                throw e;
            }

            auditManual(exchange, principal, "pull", name, "success", countRecords(data), null);
            reply(exchange, 200, data);
        } else if (method.equals("PUT")) {
            JsonNode body = readBody(exchange);

            try {
                if (sync != null && principal != null) {
                    // The records are the source of truth; the section tables are rewritten from them. A save never
                    // erases what it does not mention, except an administrator's explicit restore (manual intent).
                    boolean restore = "manual".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("X-DevLife-Sync-Intent"));

                    sync.legacyPut(userId, principal.deviceId(), name, body, restore);
                } else {
                    section.saver().save(provider, userId, body);
                }
            } catch (StorageException e) {
                audit(principal, "push", name, "failed", 0, e.code().name());
                throw e;
            }

            audit(principal, "push", name, "success", countRecords(body), null);
            reply(exchange, 200, json.createObjectNode().put("saved", name));
        } else {
            throw new StorageException(StorageErrorCode.NOT_FOUND, "Method " + method + " is not supported");
        }
    }

    // The sync API (sync model v3), always as the signed-in user and, for the device, the one the session was opened
    // from. Nothing here takes a user id from the request.
    //
    //   POST /api/sync/heartbeat   {watermark, queueDepth, state, appVersion, lastError}
    //   GET  /api/sync/snapshot    every live record with its version
    //   GET  /api/sync/changes     ?since=N&epoch=E&limit=L
    //   POST /api/sync/push        {since, epoch, queueDepth, state, ops:[{opId, section, key, kind, baseVersion, value}]}
    //   GET  /api/sync/diagnostics the state of this user's synchronization and of each of their devices
    //   GET  /api/sync/history     ?device=&limit=   what happened: pushes, pulls, conflicts and how they were settled
    //   GET  /api/sync/conflicts   ?state=DETECTED
    //   POST /api/sync/conflicts/{id}/resolve   {choice: local|remote|custom, value}
    private void routeSync(HttpExchange exchange, String name, String method) throws IOException, StorageException {
        if (sync == null || auth == null) {
            throw new StorageException(StorageErrorCode.STORAGE_DISABLED,
                    "Synchronization needs MySQL: set storage.mode=hybrid or mysql in the bridge.");
        }

        Principal principal = authorize(exchange);
        String userId = principal.user().id();
        String deviceId = principal.deviceId();
        Map<String, String> query = query(exchange);

        switch (name) {
            case "heartbeat" -> {
                requireMethod(method, "POST");
                reply(exchange, 200, sync.heartbeat(userId, deviceId, readBody(exchange, MAX_SYNC_BODY_BYTES)));
            }
            case "snapshot" -> {
                requireMethod(method, "GET");

                ObjectNode body = sync.snapshot(userId, deviceId);

                audit(principal, "pull", "sync", "success", body.path("records").size(), null);
                reply(exchange, 200, body);
            }
            case "changes" -> {
                requireMethod(method, "GET");

                ObjectNode body = sync.changes(userId, deviceId, number(query.get("since"), 0),
                        query.containsKey("epoch") ? number(query.get("epoch"), 0) : null, (int) number(query.get("limit"), 200));

                if (body.path("changes").size() > 0) {
                    audit(principal, "pull", "sync", "success", body.path("changes").size(), null);
                }

                reply(exchange, 200, body);
            }
            case "push" -> {
                requireMethod(method, "POST");

                JsonNode request = readBody(exchange, MAX_SYNC_BODY_BYTES);
                ObjectNode body;

                try {
                    body = sync.push(userId, deviceId, request);
                } catch (StorageException e) {
                    audit(principal, "push", "sync", "failed", 0, e.code().name());
                    throw e;
                }

                if (request.path("ops").size() > 0) {
                    audit(principal, "push", "sync", "success", request.path("ops").size(),
                            body.path("conflicts").asInt() > 0 ? body.path("conflicts").asInt() + " conflito(s)" : null);
                }

                reply(exchange, 200, body);
            }
            case "diagnostics" -> {
                requireMethod(method, "GET");
                reply(exchange, 200, sync.diagnostics(userId, deviceId));
            }
            case "history" -> {
                requireMethod(method, "GET");
                reply(exchange, 200, sync.history(userId, query.get("device"), (int) number(query.get("limit"), 50)));
            }
            case "conflicts" -> {
                requireMethod(method, "GET");
                reply(exchange, 200, sync.conflicts(userId, query.get("state")));
            }
            default -> {
                java.util.regex.Matcher resolve = java.util.regex.Pattern.compile("^conflicts/(\\d+)/resolve$").matcher(name);

                if (!resolve.matches()) {
                    throw new StorageException(StorageErrorCode.NOT_FOUND, "No such endpoint: " + method + " /api/sync/" + name);
                }

                requireMethod(method, "POST");

                JsonNode request = readBody(exchange, MAX_SYNC_BODY_BYTES);

                reply(exchange, 200, sync.resolve(userId, deviceId, Long.parseLong(resolve.group(1)),
                        request.path("choice").asText(""), request.path("value")));
            }
        }
    }

    // The learning event store, always as the signed-in user and the device the session was opened from.
    //
    //   POST /api/events/batch     [{id?, eventType, conceptId?, occurredAt, payload}]  (or {events: [...]})
    //   GET  /api/events/summary   ?since=ISO&until=ISO   what this user did in the period
    private void routeEvents(HttpExchange exchange, String name, String method) throws IOException, StorageException {
        if (events == null || auth == null) {
            throw new StorageException(StorageErrorCode.STORAGE_DISABLED,
                    "Learning events need MySQL: set storage.mode=hybrid or mysql in the bridge.");
        }

        Principal principal = authorize(exchange);
        String userId = principal.user().id();

        switch (name) {
            case "batch" -> {
                requireMethod(method, "POST");
                reply(exchange, 200, events.ingest(userId, principal.deviceId(), readBody(exchange, MAX_EVENTS_BODY_BYTES)));
            }
            case "summary" -> {
                requireMethod(method, "GET");

                Map<String, String> query = query(exchange);

                reply(exchange, 200, events.summary(userId, query.get("since"), query.get("until")));
            }
            case "focus-total" -> {
                requireMethod(method, "GET");
                reply(exchange, 200, events.focusTotal(userId));
            }
            default -> throw new StorageException(StorageErrorCode.NOT_FOUND, "No such endpoint: " + method + " /api/events/" + name);
        }
    }

    // The governance exercises and the War Room Lab. A sync always writes the signed-in user's own rows (the request
    // names nobody); reading is for the user themselves or for leadership (MANAGER, ADMIN).
    //
    //   POST /api/governance/inbox/sync     {decisions: [{requestId, status, attempts, auditorNotes, decidedAt}], remove: [id]}
    //   remove: ids, or {id, removedAt}: a cleared record is remembered (a tombstone), and every answer lists them in "removed"
    //   GET  /api/governance/inbox/{userId}
    //   POST /api/incidents/sync            {resolutions: [{incidentId, selectedOption, isCorrect, attempts, resolvedAt}], remove: [id],
    //                                        streak: {currentStreak, lastDateUtc}}
    //   GET  /api/incidents/{userId}        {resolutions, removed, streak}
    //   POST /api/governance/audits/sync    {audits: [{contractId, attempts, auditedAt}], remove: [id]}
    //   GET  /api/governance/audits/{userId}
    private void routeGovernance(HttpExchange exchange, String name, String method) throws IOException, StorageException {
        if (governance == null || authenticator == null) {
            throw new StorageException(StorageErrorCode.STORAGE_DISABLED,
                    "Governance records need MySQL: set storage.mode=hybrid or mysql in the bridge.");
        }

        Principal principal = authorize(exchange);
        String kind;
        String rest;

        if (name.startsWith("governance/inbox/")) {
            kind = "inbox";
            rest = name.substring("governance/inbox/".length());
        } else if (name.startsWith("governance/audits/")) {
            kind = "audits";
            rest = name.substring("governance/audits/".length());
        } else if (name.startsWith("governance/activities/")) {
            kind = "activities";
            rest = name.substring("governance/activities/".length());
        } else if (name.startsWith("incidents/")) {
            kind = "incidents";
            rest = name.substring("incidents/".length());
        } else {
            throw new StorageException(StorageErrorCode.NOT_FOUND, "No such endpoint: " + method + " /api/" + name);
        }

        if (rest.isBlank() || rest.contains("/")) {
            throw new StorageException(StorageErrorCode.NOT_FOUND, "No such endpoint: " + method + " /api/" + name);
        }

        if (rest.equals("sync")) {
            requireMethod(method, "POST");

            JsonNode body = readBody(exchange, MAX_GOVERNANCE_BODY_BYTES);
            String userId = principal.user().id();

            reply(exchange, 200, switch (kind) {
                case "inbox" -> governance.syncDecisions(userId, body);
                case "audits" -> governance.syncAudits(userId, body);
                case "activities" -> governance.syncActivities(userId, body);
                default -> governance.syncIncidents(userId, body);
            });
            return;
        }

        requireMethod(method, "GET");

        if (!USER_ID.matcher(rest).matches()) {
            throw new StorageException(StorageErrorCode.INVALID_DATA, "The user id is not valid.");
        }

        if (!rest.equals(principal.user().id()) && !principal.can(Permission.LEADERSHIP_VIEW)) {
            throw new StorageException(StorageErrorCode.FORBIDDEN, "Somente a liderança pode ver os dados de outra pessoa.");
        }

        reply(exchange, 200, switch (kind) {
            case "inbox" -> governance.decisions(rest);
            case "audits" -> governance.audits(rest);
            case "activities" -> governance.activities(rest);
            default -> governance.incidents(rest);
        });
    }

    private void routeExerciseAttempts(HttpExchange exchange, String method) throws IOException, StorageException {
        Principal principal = authorize(exchange);
        String userId = principal.user().id();

        if (method.equals("GET")) {
            reply(exchange, 200, provider.loadExercises(userId));
            return;
        }

        if (method.equals("POST") || method.equals("PUT")) {
            JsonNode body = readBody(exchange);
            JsonNode current = provider.loadExercises(userId);
            ObjectNode merged = json.createObjectNode();
            ObjectNode resultsNode = merged.putObject("results");

            if (current != null && current.path("results").isObject()) {
                resultsNode.setAll((ObjectNode) current.path("results"));
            }

            if (body != null && body.path("results").isObject()) {
                resultsNode.setAll((ObjectNode) body.path("results"));
            } else if (body != null && body.isObject() && body.path("exerciseId").isTextual()) {
                String exerciseId = body.path("exerciseId").asText();
                ObjectNode item = resultsNode.putObject(exerciseId);
                if (body.path("conceptId").isTextual()) {
                    item.put("conceptId", body.path("conceptId").asText());
                }
                item.put("correct", body.path("correct").asBoolean(false));
                item.put("attempts", Math.max(1, body.path("attempts").asInt(1)));
                item.put("score", body.path("score").asDouble(body.path("correct").asBoolean(false) ? 10.0 : 0.0));
                item.put("lastAnswer", body.path("lastAnswer").asText("0"));
                item.put("lastAttemptAt", body.path("lastAttemptAt").asText(java.time.Instant.now().toString()));
                if (body.path("exerciseFingerprint").isTextual()) {
                    item.put("exerciseFingerprint", body.path("exerciseFingerprint").asText());
                }
            }

            if (sync != null) {
                sync.legacyPut(userId, principal.deviceId(), "practice", merged, false);
            } else {
                provider.saveExercises(userId, merged);
            }

            reply(exchange, 200, json.createObjectNode().put("saved", "exercise_attempts"));
            return;
        }

        throw new StorageException(StorageErrorCode.NOT_FOUND, "Method " + method + " is not supported");
    }

    private static void requireMethod(String actual, String expected) throws StorageException {
        if (!actual.equals(expected)) {
            throw new StorageException(StorageErrorCode.NOT_FOUND, "Method " + actual + " is not supported here");
        }
    }

    private static long number(String text, long fallback) {
        try {
            return text == null ? fallback : Long.parseLong(text.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    // Accounts, sessions and the platform's own endpoints.
    private void routeAuth(HttpExchange exchange, String name, String method) throws IOException, StorageException {
        if (auth == null) {
            throw new StorageException(StorageErrorCode.STORAGE_DISABLED,
                    "Accounts need MySQL: set storage.mode=hybrid or mysql in the bridge.");
        }

        if (name.equals("platform/health")) {
            if (!method.equals("GET")) {
                throw new StorageException(StorageErrorCode.NOT_FOUND, "Method " + method + " is not supported");
            }

            AuthService.require(auth.authenticate(bearerToken(exchange)), Permission.PLATFORM_VIEW);
            reply(exchange, 200, monitor.platformHealth());
            return;
        }

        boolean hasBody = method.equals("POST") || method.equals("PATCH") || method.equals("PUT");
        AuthApi.Reply reply = new AuthApi(auth).handle(new AuthApi.Request(
                method,
                name,
                query(exchange),
                hasBody ? readBody(exchange, MAX_AUTH_BODY_BYTES) : null,
                bearerToken(exchange),
                exchange.getRequestHeaders().getFirst("X-DevLife-Device"),
                decodedName(exchange.getRequestHeaders().getFirst("X-DevLife-Device-Name")),
                exchange.getRequestHeaders().getFirst("User-Agent")));

        reply(exchange, reply.status(), reply.body());
    }

    // The device's name travels URL-encoded (it is free text, and headers are not); a name that
    // does not decode is no name.
    private static String decodedName(String header) {
        if (header == null) {
            return null;
        }

        try {
            return java.net.URLDecoder.decode(header.replace("+", "%2B"), StandardCharsets.UTF_8).strip();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static Map<String, String> query(HttpExchange exchange) {
        Map<String, String> values = new HashMap<>();
        String raw = exchange.getRequestURI().getRawQuery();

        if (raw == null || raw.isBlank()) {
            return values;
        }

        for (String pair : raw.split("&")) {
            int at = pair.indexOf('=');
            String key = at < 0 ? pair : pair.substring(0, at);
            String value = at < 0 ? "" : pair.substring(at + 1);

            values.put(java.net.URLDecoder.decode(key, StandardCharsets.UTF_8),
                    java.net.URLDecoder.decode(value, StandardCharsets.UTF_8));
        }

        return values;
    }

    private static String bearerToken(HttpExchange exchange) {
        String header = exchange.getRequestHeaders().getFirst("Authorization");

        return header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) ? header.substring(7).trim() : null;
    }

    // Every learner-data request needs a signed-in user. Pushing or pulling on
    // purpose (the manual intent) needs an administrator; the browser keeping
    // itself in step with MySQL is the system's own work and needs only a session.
    private Principal authorize(HttpExchange exchange) throws StorageException {
        if (authenticator == null) {
            return null;
        }

        Principal principal = authenticator.authenticate(bearerToken(exchange));

        AuthService.require(principal, Permission.SYSTEM_AUTO_SYNC);

        if ("manual".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("X-DevLife-Sync-Intent"))) {
            AuthService.require(principal, Permission.ADMIN_MANUAL_SYNC);
        }

        return principal;
    }

    // The sync trail: who (user), where (device) and under which session. A failure to write
    // it never fails the request it describes.
    private void audit(Principal principal, String operation, String section, String status, int records, String detail) {
        if (principal == null || ownership == null) {
            return;
        }

        try {
            ownership.recordSync(principal.user().id(), principal.deviceId(), principal.sessionId(), operation, section,
                    status, records, detail);
        } catch (StorageException e) {
            RuntimeLog.warn("sync-audit-failed", "não foi possível registrar o evento de sync: " + e.code());
        }
    }

    // Reads happen all the time (the automatic sync); only a person's own pull is worth a line.
    private void auditManual(HttpExchange exchange, Principal principal, String operation, String section, String status,
            int records, String detail) {
        if ("manual".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("X-DevLife-Sync-Intent"))) {
            audit(principal, operation, section, status, records, detail);
        }
    }

    // How many records a section holds: the entries of its collections.
    static int countRecords(JsonNode section) {
        if (section == null || !section.isObject()) {
            return 0;
        }

        int total = 0;

        for (JsonNode child : section) {
            total += child.isContainerNode() ? child.size() : 1;
        }

        return total;
    }

    private boolean isAdministrator(HttpExchange exchange) {
        if (auth == null) {
            return false;
        }

        try {
            return auth.authenticate(bearerToken(exchange)).can(Permission.SYNC_VIEW);
        } catch (StorageException e) {
            return false;
        }
    }

    // Anyone may ask whether the platform is up and which part is not; the answer is
    // what the watchdog last saw, so it comes at once even when MySQL does not answer.
    // What it says about the database and the errors behind it is for administrators.
    private JsonNode health(boolean detailed) {
        StorageHealth health = monitor.storageHealth();
        ObjectNode body = monitor.publicHealth();

        body.put("mode", config.mode().id());
        body.put("provider", health.provider());
        body.put("accounts", auth != null);

        if (detailed) {
            ObjectNode details = body.putObject("details");

            details.put("database", config.database());
            details.put("host", config.host() + ":" + config.port());
        }

        if (health.errorCode() != null) {
            ObjectNode error = body.putObject("error");

            error.put("code", health.errorCode().name());

            if (detailed) {
                error.put("message", health.message());
                health.missingTables().forEach(error.putArray("missingTables")::add);
            }
        }

        return body;
    }

    private JsonNode coursesCatalog() {
        ObjectNode body = json.createObjectNode();
        var list = body.putArray("courses");

        list.addObject()
                .put("id", "java-se-completo")
                .put("slug", "java-se-completo")
                .put("title", "Java & Arquitetura Backend")
                .put("category", "Backend")
                .put("description", "Formação completa em Java SE, Orientação a Objetos, Coleções, Exceções, Threads, JDBC e fundamentos de arquitetura backend.")
                .put("icon", "coffee")
                .put("modulesCount", 9)
                .put("lessonsCount", 116)
                .put("isDefault", true)
                .put("status", "PUBLISHED");

        list.addObject()
                .put("id", "react-typescript-core")
                .put("slug", "react-typescript-core")
                .put("title", "React & Engenharia de Front-end")
                .put("category", "Frontend")
                .put("description", "descrição")
                .put("icon", "layout")
                .put("modulesCount", 6)
                .put("lessonsCount", 48)
                .put("isDefault", false)
                .put("status", "PUBLISHED");

        list.addObject()
                .put("id", "cloud-devops-retail")
                .put("slug", "cloud-devops-retail")
                .put("title", "Cloud & DevOps para Retail Tech")
                .put("category", "DevOps")
                .put("description", "descrição")
                .put("icon", "cloud")
                .put("modulesCount", 5)
                .put("lessonsCount", 36)
                .put("isDefault", false)
                .put("status", "PUBLISHED");

        return body;
    }

    private JsonNode readBody(HttpExchange exchange) throws IOException, StorageException {
        return readBody(exchange, MAX_BODY_BYTES);
    }

    private JsonNode readBody(HttpExchange exchange, int limit) throws IOException, StorageException {
        // handle() has already read it, before the request took a database slot.
        byte[] bytes = bodies.get(exchange);

        if (bytes == null) {
            bytes = receive(exchange, limit);
        }

        try {
            return json.readTree(new String(bytes, StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new StorageException(StorageErrorCode.INVALID_DATA, "The body is not valid JSON", e);
        }
    }

    // The body as it arrives, within its limit. This is where a client that stalls would hold a thread:
    // it happens before a database slot is taken, and the request deadline closes the exchange under it.
    private static byte[] receive(HttpExchange exchange, int limit) throws IOException, StorageException {
        try (InputStream in = exchange.getRequestBody()) {
            byte[] bytes = in.readNBytes(limit + 1);

            if (bytes.length > limit) {
                throw new StorageException(StorageErrorCode.PAYLOAD_TOO_LARGE,
                        "The request is larger than " + limit / 1024 + " KB");
            }

            return bytes;
        }
    }

    // Accounts, users and the platform take small bodies; the learner's data takes up to MAX_BODY_BYTES.
    private static int bodyLimit(String path) {
        if (path.startsWith("/api/sync/")) {
            return MAX_SYNC_BODY_BYTES;
        }

        if (path.startsWith("/api/events/")) {
            return MAX_EVENTS_BODY_BYTES;
        }

        if (path.startsWith("/api/governance/") || path.startsWith("/api/incidents/")) {
            return MAX_GOVERNANCE_BODY_BYTES;
        }

        return path.startsWith("/api/auth/") || path.startsWith("/api/users") || path.startsWith("/api/platform/")
                || path.startsWith("/api/manager/")
                ? MAX_AUTH_BODY_BYTES
                : MAX_BODY_BYTES;
    }

    // CORS: only pages served from this machine may call the bridge.
    private void addCors(HttpExchange exchange) {
        String origin = exchange.getRequestHeaders().getFirst("Origin");
        Headers headers = exchange.getResponseHeaders();

        headers.add("Vary", "Origin");

        if (origin != null && LOCAL_ORIGIN.matcher(origin).matches()) {
            headers.add("Access-Control-Allow-Origin", origin);
            headers.add("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
            headers.add("Access-Control-Allow-Headers",
                    "Content-Type, Authorization, X-DevLife-Device, X-DevLife-Device-Name, X-DevLife-Sync-Intent");
        }
    }

    private void error(HttpExchange exchange, StorageException failure) throws IOException {
        if (LOGGED_AUTH_ERRORS.contains(failure.code())) {
            RuntimeLog.warn("authentication-error", failure.code() + " em " + exchange.getRequestMethod()
                    + " " + exchange.getRequestURI().getPath());
        } else if (failure.code() == StorageErrorCode.INTERNAL) {
            RuntimeLog.error("internal-error", exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath()
                    + ": " + failure.getMessage());
        }

        ObjectNode body = json.createObjectNode();
        ObjectNode error = body.putObject("error");

        error.put("code", failure.code().name());
        error.put("message", String.valueOf(failure.getMessage()));

        if (failure.field() != null) {
            error.put("field", failure.field());
        }

        reply(exchange, failure.code().httpStatus(), body);
    }

    private void reply(HttpExchange exchange, int status, JsonNode body) throws IOException {
        byte[] bytes = json.writeValueAsBytes(body);

        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);

        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
