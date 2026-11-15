package com.devlife.runtime;

import com.devlife.auth.AuthStore;
import com.devlife.auth.OwnershipStore;
import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.devlife.persistence.StorageHealth;
import com.devlife.persistence.StorageProvider;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;

// The bridge's watchdog. Every few seconds it asks, and remembers the answer to:
//
//   database         can MySQL be reached with the configured credentials?   (ConnectionPool.probe)
//   authentication   do the account tables answer: users, sessions?           (AuthStore.accountCensus)
//   sync             does the learner's storage work, with all its tables?    (StorageProvider.health)
//   deviceRegistry   does the device registry (auth_sessions.device_id) answer? (AuthStore.deviceCensus)
//
// and records what happens to each: failures, recoveries, and (for MySQL) the
// retries and reconnections. Every change of state goes to logs/runtime.log.
//
// It is also what brings the platform back after an outage: while MySQL is down
// it keeps knocking, with a growing pause, and the first answer re-opens the
// pool. Nothing needs restarting. /api/health and /api/platform/health only
// read what it last saw, so they answer instantly even when MySQL does not.
public final class RuntimeMonitor implements AutoCloseable {

    public enum Health { UNKNOWN, UP, DOWN, DISABLED }

    public static final String DATABASE = "database";
    public static final String AUTHENTICATION = "authentication";
    public static final String SYNC = "sync";
    public static final String DEVICE_REGISTRY = "deviceRegistry";

    static final long INTERVAL_MS = 5_000;
    // The watchdog itself counts as healthy while its last pass is this recent.
    private static final long STALE_AFTER_MS = 30_000;
    // The sync trail is trimmed about once an hour.
    private static final long PURGE_EVERY_CYCLES = 720;

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private static final class Tracker {
        Health health = Health.UNKNOWN;
        String detail;
        Instant since = Instant.now();
        long failures;
        long recoveries;
    }

    private final ConnectionPool pool;
    private final StorageProvider provider;
    private final AuthStore accounts;
    private final OwnershipStore ownership;
    private final Instant startedAt = Instant.now();
    private final Map<String, Tracker> components = new LinkedHashMap<>();
    private final ScheduledExecutorService scheduler;

    // What the bridge's own watchdog (BridgeWatchdog) knows: PID, port, listening, health reachable.
    private volatile java.util.function.Supplier<ObjectNode> bridgeStatus = () -> null;
    private volatile Instant lastCycleAt;
    private volatile StorageHealth storageHealth = StorageHealth.disabled("none");
    private volatile long users;
    private volatile long activeSessions;
    private volatile long devices;
    private volatile long activeDevices;
    private volatile long ownedUsers;
    private volatile long ownedDevices;
    private volatile long ownedSessions;
    private volatile Health overall = Health.UNKNOWN;
    private volatile long cycles;
    private long failures;
    private long recoveries;

    // pool, accounts and ownership are null when MySQL is not used (storage.mode=local).
    public RuntimeMonitor(ConnectionPool pool, StorageProvider provider, AuthStore accounts, OwnershipStore ownership) {
        this.pool = pool;
        this.provider = provider;
        this.accounts = accounts;
        this.ownership = ownership;

        for (String name : List.of(DATABASE, AUTHENTICATION, SYNC, DEVICE_REGISTRY)) {
            components.put(name, new Tracker());
        }

        ThreadFactory daemon = task -> {
            Thread thread = new Thread(task, "devlife-watchdog");

            thread.setDaemon(true);
            return thread;
        };

        this.scheduler = Executors.newSingleThreadScheduledExecutor(daemon);
    }

    // Sync model v3 numbers for the administrators (the lag of the slowest device, the conflicts waiting).
    private volatile java.util.function.Supplier<Map<String, Object>> syncStatistics = Map::of;

    public void setSyncStatistics(java.util.function.Supplier<Map<String, Object>> statistics) {
        this.syncStatistics = statistics;
    }

    // Learning events (Sprint 26): how fast they are arriving and what the bridge has done with them.
    private volatile java.util.function.Supplier<Map<String, Object>> eventStatistics = Map::of;

    public void setEventStatistics(java.util.function.Supplier<Map<String, Object>> statistics) {
        this.eventStatistics = statistics;
    }

    public void setBridgeStatus(java.util.function.Supplier<ObjectNode> status) {
        this.bridgeStatus = status;
    }

    // Initializes the sync layer, the device registry and the accounts check with
    // a first pass, then keeps watching in the background.
    public void start() {
        cycle();
        schedule();
        RuntimeLog.info("watchdog-started", "vigiando banco, autenticação, sync e registro de dispositivos a cada "
                + INTERVAL_MS / 1000 + "s");
    }

    private void schedule() {
        long delay = pool != null && pool.state() == ConnectionPool.State.DOWN
                ? pool.nextRetryDelayMillis()
                : INTERVAL_MS;

        scheduler.schedule(() -> {
            try {
                cycle();
            } finally {
                schedule();
            }
        }, delay, TimeUnit.MILLISECONDS);
    }

    // One pass over every component. Public so a test can drive it.
    public void cycle() {
        try {
            if (pool == null) {
                for (String name : components.keySet()) {
                    update(name, Health.DISABLED, "storage.mode=local: o MySQL não é usado");
                }

                storageHealth = provider.health();
            } else if (!pool.probe()) {
                ConnectionPool.Status status = pool.status();
                String reason = status.lastError() == null ? "MySQL inacessível" : status.lastError();
                StorageErrorCode code = status.lastErrorCode() == null
                        ? StorageErrorCode.DATABASE_UNAVAILABLE
                        : status.lastErrorCode();

                update(DATABASE, Health.DOWN, reason);
                update(AUTHENTICATION, Health.DOWN, "Aguardando o MySQL");
                update(SYNC, Health.DOWN, "Aguardando o MySQL");
                update(DEVICE_REGISTRY, Health.DOWN, "Aguardando o MySQL");
                storageHealth = StorageHealth.error(provider.name(), new StorageException(code, reason), List.of());
            } else {
                update(DATABASE, Health.UP, null);
                checkAccounts();
                checkSync();
            }
        } catch (RuntimeException e) {
            RuntimeLog.error("watchdog-error", String.valueOf(e));
        }

        cycles++;
        lastCycleAt = Instant.now();
        track(overallHealth());
    }

    private void checkAccounts() {
        try {
            AuthStore.AccountCensus census = accounts.accountCensus();

            users = census.users();
            activeSessions = census.activeSessions();
            update(AUTHENTICATION, Health.UP, null);
        } catch (StorageException e) {
            update(AUTHENTICATION, Health.DOWN, reasonOf(e));
        }

        try {
            OwnershipStore.Census census = ownership.census();

            ownedUsers = census.ownedUsers();
            ownedDevices = census.ownedDevices();
            ownedSessions = census.ownedSessions();
        } catch (StorageException e) {
            // Missing ownership tables already show as "Migration Required" on sync; the numbers just stay as they were.
            RuntimeLog.warn("ownership-census", "não foi possível contar a propriedade: " + e.code());
        }

        if (cycles % PURGE_EVERY_CYCLES == 0) {
            try {
                int purged = ownership.purgeSyncEvents();

                if (purged > 0) {
                    RuntimeLog.info("sync-events-purged", purged + " eventos de sync com mais de 90 dias removidos");
                }
            } catch (StorageException e) {
                RuntimeLog.warn("sync-events-purge", "não foi possível limpar o histórico antigo: " + e.code());
            }
        }

        try {
            AuthStore.DeviceCensus census = accounts.deviceCensus();

            devices = census.devices();
            activeDevices = census.activeDevices();
            update(DEVICE_REGISTRY, Health.UP, null);
        } catch (StorageException e) {
            update(DEVICE_REGISTRY, Health.DOWN, reasonOf(e));
        }
    }

    private void checkSync() {
        StorageHealth health = provider.health();

        storageHealth = health;

        switch (health.status()) {
            case "ok" -> update(SYNC, Health.UP, null);
            case "disabled" -> update(SYNC, Health.DISABLED, health.message());
            default -> update(SYNC, Health.DOWN, reasonOf(health));
        }
    }

    private static String reasonOf(StorageException e) {
        return e.code() == StorageErrorCode.MISSING_SCHEMA ? "Migração necessária: " + e.getMessage() : e.getMessage();
    }

    private static String reasonOf(StorageHealth health) {
        return health.errorCode() == StorageErrorCode.MISSING_SCHEMA
                ? "Migração necessária: " + health.message()
                : health.message();
    }

    // Records a component's state and what a change means: a failure when it goes
    // down, a recovery when it comes back.
    private synchronized void update(String name, Health next, String detail) {
        Tracker tracker = components.get(name);
        Health before = tracker.health;

        tracker.detail = detail;

        if (before == next) {
            return;
        }

        tracker.health = next;
        tracker.since = Instant.now();

        if (next == Health.DOWN) {
            tracker.failures++;
            RuntimeLog.warn("health-transition", name + " " + before + " -> DOWN" + (detail == null ? "" : ": " + detail));

            if (name.equals(AUTHENTICATION)) {
                RuntimeLog.error("authentication-error", "a autenticação está indisponível"
                        + (detail == null ? "" : ": " + detail));
            }
        } else if (before == Health.DOWN) {
            tracker.recoveries++;
            RuntimeLog.info("health-transition", name + " DOWN -> " + next);

            if (name.equals(AUTHENTICATION)) {
                RuntimeLog.info("authentication-recovered", "a autenticação voltou");
            }
        } else {
            RuntimeLog.info("health-transition", name + " " + before + " -> " + next);
        }
    }

    private Health overallHealth() {
        boolean anyDown = components.values().stream().anyMatch(tracker -> tracker.health == Health.DOWN);

        return anyDown ? Health.DOWN : Health.UP;
    }

    private synchronized void track(Health next) {
        Health before = overall;

        overall = next;

        if (before == next) {
            return;
        }

        if (next == Health.DOWN) {
            failures++;
            RuntimeLog.warn("platform-health", "plataforma " + before + " -> DOWN");
        } else if (before == Health.DOWN) {
            recoveries++;
            RuntimeLog.info("platform-health", "plataforma DOWN -> UP (recuperada)");
        } else {
            RuntimeLog.info("platform-health", "plataforma " + before + " -> " + next);
        }
    }

    // Reading ---------------------------------------------------------------------------

    public synchronized Health health(String component) {
        return components.get(component).health;
    }

    public Health overall() {
        return overall;
    }

    public StorageHealth storageHealth() {
        return storageHealth;
    }

    // Are the platform services (this watchdog) still running?
    public Health platformServices() {
        Instant last = lastCycleAt;

        return last != null && Duration.between(last, Instant.now()).toMillis() < STALE_AFTER_MS
                ? Health.UP
                : Health.DOWN;
    }

    // What anybody may know: is the platform up, and which part is not. No details.
    public synchronized ObjectNode publicHealth() {
        ObjectNode body = JSON.objectNode();

        body.put("status", overall.name());

        for (String name : components.keySet()) {
            body.put(name, components.get(name).health.name());
        }

        body.put("platformServices", platformServices().name());
        body.put("timestamp", Instant.now().toString());
        return body;
    }

    private static void putStatistics(ObjectNode node, Map<String, Object> statistics) {
        for (Map.Entry<String, Object> entry : new java.util.TreeMap<>(statistics).entrySet()) {
            Object value = entry.getValue();

            if (value instanceof Number number) {
                node.put(entry.getKey(), number.longValue());
            } else {
                node.put(entry.getKey(), String.valueOf(value));
            }
        }
    }

    // The administrators' view: the same, plus the numbers, the pool and the counters.
    public synchronized ObjectNode platformHealth() {
        ObjectNode body = JSON.objectNode();

        body.put("bridge", "UP");

        for (String name : components.keySet()) {
            body.put(name.equals(DEVICE_REGISTRY) ? "deviceRegistry" : name, components.get(name).health.name());
        }

        body.put("platformServices", platformServices().name());
        body.put("devices", devices);
        body.put("activeDevices", activeDevices);
        body.put("users", users);
        body.put("activeSessions", activeSessions);
        body.put("ownedUsers", ownedUsers);
        body.put("ownedDevices", ownedDevices);
        body.put("ownedSessions", ownedSessions);
        body.put("timestamp", Instant.now().toString());

        ObjectNode detail = body.putObject("components");

        for (Map.Entry<String, Tracker> entry : components.entrySet()) {
            Tracker tracker = entry.getValue();
            ObjectNode node = detail.putObject(entry.getKey());

            node.put("status", tracker.health.name());
            node.put("since", tracker.since.toString());
            node.put("failures", tracker.failures);
            node.put("recoveries", tracker.recoveries);

            if (tracker.detail != null) {
                node.put("detail", tracker.detail);
            }
        }

        ObjectNode bridge = bridgeStatus.get();

        if (bridge != null) {
            body.set("bridgeProcess", bridge);
        }

        putStatistics(body.putObject("syncModel"), syncStatistics.get());
        putStatistics(body.putObject("learningEvents"), eventStatistics.get());

        ObjectNode runtime = body.putObject("runtime");

        runtime.put("startedAt", startedAt.toString());
        runtime.put("uptimeSeconds", Duration.between(startedAt, Instant.now()).toSeconds());
        runtime.put("checkIntervalSeconds", INTERVAL_MS / 1000);
        runtime.put("checks", cycles);
        runtime.put("lastCheckAt", lastCycleAt == null ? null : lastCycleAt.toString());
        runtime.put("failures", failures);
        runtime.put("recoveries", recoveries);

        if (pool != null) {
            ConnectionPool.Status status = pool.status();
            ObjectNode node = body.putObject("pool");

            node.put("state", status.state().name());
            node.put("active", status.active());
            node.put("idle", status.idle());
            node.put("total", status.total());
            node.put("waiting", status.waiting());
            node.put("maximum", status.maximum());
            runtime.put("retries", status.retries());
            runtime.put("reconnections", status.reconnections());
        } else {
            runtime.put("retries", 0);
            runtime.put("reconnections", 0);
        }

        return body;
    }

    @Override
    public void close() {
        scheduler.shutdownNow();
    }
}
