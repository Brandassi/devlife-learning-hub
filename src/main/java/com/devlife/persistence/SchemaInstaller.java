package com.devlife.persistence;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

// Creates the database and the tables, then brings a database from an earlier sprint
// to the current shape (OwnershipMigration). Every step is idempotent, so it is
// safe to run again. The account that creates them is mysql.admin.user when it
// is set, otherwise the application's own user (which then needs CREATE).
public final class SchemaInstaller {

    private SchemaInstaller() {
    }

    public static OwnershipMigration.Report install(StorageConfig config) throws StorageException {
        String user = config.adminUser().isBlank() ? config.user() : config.adminUser();
        String password = config.adminUser().isBlank() ? config.password() : config.adminPassword();

        try {
            JdbcDriver.register();

            try (Connection server = DriverManager.getConnection(config.jdbcUrl(false), user, password);
                    Statement statement = server.createStatement()) {
                statement.executeUpdate("CREATE DATABASE IF NOT EXISTS `" + config.database()
                        + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            }

            try (Connection database = DriverManager.getConnection(config.jdbcUrl(true), user, password);
                    Statement statement = database.createStatement()) {
                for (String sql : statements()) {
                    statement.executeUpdate(sql);
                }

                return OwnershipMigration.apply(database);
            }
        } catch (SQLException e) {
            throw SqlErrors.translate(e, config);
        } catch (IOException e) {
            throw new StorageException(StorageErrorCode.INTERNAL, "Could not read db/schema.sql: " + e.getMessage(), e);
        }
    }

    private static List<String> statements() throws IOException {
        try (InputStream in = SchemaInstaller.class.getResourceAsStream("/db/schema.sql")) {
            if (in == null) {
                throw new IOException("db/schema.sql is not on the classpath");
            }

            StringBuilder script = new StringBuilder();

            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\\R")) {
                if (!line.trim().startsWith("--")) {
                    script.append(line).append('\n');
                }
            }

            List<String> statements = new ArrayList<>();

            for (String statement : script.toString().split(";")) {
                if (!statement.isBlank()) {
                    statements.add(statement.trim());
                }
            }

            return statements;
        }
    }
}
