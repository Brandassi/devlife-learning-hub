package com.devlife.persistence;

import com.devlife.runtime.RuntimeLog;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

// Startup step: waits for MySQL to accept connections, then makes sure the database and the
// tables exist (SchemaInstaller is idempotent: CREATE ... IF NOT EXISTS). In a cluster the
// bridge often starts before MySQL is ready; waiting here keeps the pod from crashing.
public final class DatabaseBootstrap {

    public static final int DEFAULT_ATTEMPTS = 10;
    public static final long DEFAULT_DELAY_MS = 3_000;

    private DatabaseBootstrap() {
    }

    @FunctionalInterface
    interface Step {
        void run() throws StorageException;
    }

    // Never throws: if MySQL stays down the bridge still starts and reports the outage on
    // /api/health (the pool reconnects by itself). Returns whether the schema is ready.
    public static boolean awaitAndInstall(StorageConfig config) {
        return awaitAndInstall(config, DEFAULT_ATTEMPTS, DEFAULT_DELAY_MS, () -> probe(config),
                () -> SchemaInstaller.install(config));
    }

    static boolean awaitAndInstall(StorageConfig config, int attempts, long delayMs, Step probe, Step install) {
        int attempt = 0;

        while (attempt < attempts) {
            attempt++;

            try {
                probe.run();
                install.run();
                RuntimeLog.info("bootstrap", "MySQL pronto e schema verificado em '" + config.database() + "'"
                        + " (tentativa " + attempt + ")");
                return true;
            } catch (StorageException e) {
                RuntimeLog.warn("bootstrap", "MySQL indisponível em " + config.host() + ":" + config.port()
                        + " (tentativa " + attempt + "/" + attempts + "): [" + e.code() + "] " + e.getMessage());

                if (e.code() == StorageErrorCode.INVALID_CREDENTIALS) {
                    // Waiting does not fix a wrong password.
                    return false;
                }
            }

            if (attempt < attempts) {
                try {
                    Thread.sleep(delayMs);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
        }

        RuntimeLog.error("bootstrap", "MySQL não respondeu após " + attempts
                + " tentativas; a ponte inicia sem o banco e tentará reconectar sozinha");
        return false;
    }

    private static void probe(StorageConfig config) throws StorageException {
        try {
            JdbcDriver.register();

            try (Connection server = DriverManager.getConnection(config.jdbcUrl(false), config.user(),
                    config.password())) {
                server.isValid(2);
            }
        } catch (SQLException e) {
            throw SqlErrors.translate(e, config);
        }
    }
}
