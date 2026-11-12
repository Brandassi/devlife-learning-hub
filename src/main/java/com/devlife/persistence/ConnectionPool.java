package com.devlife.persistence;

import com.devlife.runtime.RuntimeLog;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicLong;

// The one pool of MySQL connections, shared by the learner's storage and the
// accounts (HikariCP), and the platform's memory of whether MySQL is reachable.
//
// Pool: minimumIdle 2, maximumPoolSize 10, connectionTimeout 30 s, idleTimeout
// 5 min, maxLifetime 30 min. The pool is created without needing MySQL
// (initializationFailTimeout = -1), so the bridge starts, and keeps answering,
// while MySQL is down.
//
// Recovery: when MySQL cannot be reached the pool is marked DOWN and requests
// fail at once (instead of each waiting 30 s for a connection). The watchdog
// (runtime.RuntimeMonitor) calls probe() with a growing pause until MySQL
// answers; then the stale connections are discarded, the pool is UP again and
// the next request just works. No restart is ever needed.
public final class ConnectionPool implements AutoCloseable {

    public enum State { UNKNOWN, UP, DOWN }

    // What the watchdog and the dashboard read.
    public record Status(State state, String lastError, StorageErrorCode lastErrorCode, Instant since, long failures,
            long retries, long reconnections, int active, int idle, int total, int waiting, int maximum) {
    }

    // Pause before the n-th consecutive retry: 1, 2, 3, then 5 seconds.
    private static final long[] RETRY_PAUSES_MS = {1_000, 2_000, 3_000, 5_000};

    private final StorageConfig config;
    private final HikariDataSource pool;
    private final AtomicLong failures = new AtomicLong();
    private final AtomicLong retries = new AtomicLong();
    private final AtomicLong reconnections = new AtomicLong();

    private volatile State state = State.UNKNOWN;
    private volatile String lastError;
    private volatile StorageErrorCode lastErrorCode;
    private volatile Instant since = Instant.now();
    private volatile int consecutiveFailures;

    public ConnectionPool(StorageConfig config) throws StorageException {
        this.config = config;
        JdbcDriver.register();

        HikariConfig settings = new HikariConfig();

        settings.setPoolName("devlife-pool");
        settings.setJdbcUrl(config.jdbcUrl(true));
        settings.setUsername(config.user());
        settings.setPassword(config.password());
        settings.setMinimumIdle(2);
        settings.setMaximumPoolSize(10);
        settings.setConnectionTimeout(30_000);
        settings.setIdleTimeout(300_000);
        settings.setMaxLifetime(1_800_000);
        settings.setValidationTimeout(3_000);
        settings.setInitializationFailTimeout(-1);
        this.pool = new HikariDataSource(settings);
    }

    // A connection for one operation; closing it returns it to the pool.
    public Connection get() throws StorageException {
        if (state == State.DOWN) {
            throw new StorageException(lastErrorCode == null ? StorageErrorCode.DATABASE_UNAVAILABLE : lastErrorCode,
                    "O MySQL está indisponível; o DevLife está reconectando. " + (lastError == null ? "" : lastError));
        }

        try {
            return pool.getConnection();
        } catch (SQLException e) {
            StorageException failure = translate(e);

            // A pool that is merely busy is not an outage; the watchdog decides about MySQL.
            if (isOutage(failure.code())) {
                markDown(failure);
            }

            throw failure;
        }
    }

    private static boolean isOutage(StorageErrorCode code) {
        return code == StorageErrorCode.CONNECTION_REFUSED || code == StorageErrorCode.DATABASE_UNAVAILABLE
                || code == StorageErrorCode.INVALID_CREDENTIALS || code == StorageErrorCode.MISSING_DATABASE;
    }

    // The most specific explanation the pool's exception chain holds: HikariCP
    // reports "request timed out" and keeps the real reason (refused, access
    // denied...) as the next exception.
    private StorageException translate(SQLException error) {
        StorageException best = SqlErrors.translate(error, config);

        for (SQLException next = error.getNextException(); best.code() == StorageErrorCode.INTERNAL && next != null;
                next = next.getNextException()) {
            best = SqlErrors.translate(next, config);
        }

        return best;
    }

    // Asks MySQL directly, with a short timeout, bypassing the pool, and moves the
    // pool between UP and DOWN accordingly. Returns whether MySQL answered.
    public boolean probe() {
        try (Connection connection = DriverManager.getConnection(config.jdbcUrl(true), config.user(), config.password());
                Statement statement = connection.createStatement()) {
            statement.execute("SELECT 1");
        } catch (SQLException e) {
            StorageException failure = SqlErrors.translate(e, config);

            if (state == State.DOWN) {
                retry(failure);
            } else {
                markDown(failure);
            }

            return false;
        }

        markUp();
        return true;
    }

    public long nextRetryDelayMillis() {
        int index = Math.min(Math.max(consecutiveFailures - 1, 0), RETRY_PAUSES_MS.length - 1);

        return RETRY_PAUSES_MS[index];
    }

    private synchronized void markDown(StorageException cause) {
        lastError = cause.getMessage();
        lastErrorCode = cause.code();

        if (state == State.DOWN) {
            return;
        }

        state = State.DOWN;
        since = Instant.now();
        consecutiveFailures = 1;
        failures.incrementAndGet();
        RuntimeLog.error("database-down", "MySQL indisponível [" + cause.code() + "]: " + cause.getMessage());
    }

    // The n-th attempt while MySQL is down. The first five are logged, then one in twelve.
    private synchronized void retry(StorageException cause) {
        long attempt = retries.incrementAndGet();

        consecutiveFailures++;
        lastError = cause.getMessage();
        lastErrorCode = cause.code();

        if (consecutiveFailures <= 6 || consecutiveFailures % 12 == 0) {
            RuntimeLog.warn("database-retry", "tentativa " + (consecutiveFailures - 1) + " falhou ["
                    + cause.code() + "]; próxima em " + nextRetryDelayMillis() / 1000 + "s (total de tentativas " + attempt + ")");
        }
    }

    private synchronized void markUp() {
        State before = state;

        if (before == State.UP) {
            return;
        }

        Duration outage = Duration.between(since, Instant.now());

        state = State.UP;
        since = Instant.now();
        consecutiveFailures = 0;
        lastError = null;
        lastErrorCode = null;

        if (before == State.DOWN) {
            // What was open before the outage is dead; let the pool open fresh connections.
            HikariPoolMXBean metrics = pool.getHikariPoolMXBean();

            if (metrics != null) {
                metrics.softEvictConnections();
            }

            reconnections.incrementAndGet();
            RuntimeLog.info("database-reconnected", "MySQL voltou após " + outage.toSeconds() + "s ("
                    + retries.get() + " tentativas no total); pool renovado");
        } else {
            RuntimeLog.info("database-up", "MySQL respondeu " + config.user() + "@" + config.host() + ":"
                    + config.port() + "/" + config.database());
        }
    }

    public State state() {
        return state;
    }

    public Status status() {
        HikariPoolMXBean metrics = pool.getHikariPoolMXBean();

        return new Status(state, lastError, lastErrorCode, since, failures.get(), retries.get(), reconnections.get(),
                metrics == null ? 0 : metrics.getActiveConnections(),
                metrics == null ? 0 : metrics.getIdleConnections(),
                metrics == null ? 0 : metrics.getTotalConnections(),
                metrics == null ? 0 : metrics.getThreadsAwaitingConnection(),
                pool.getMaximumPoolSize());
    }

    @Override
    public void close() {
        pool.close();
    }
}
