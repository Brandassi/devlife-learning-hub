package com.devlife.persistence;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

// Connection and server settings. Highest priority first: a system property
// (-Dstorage.mode=hybrid), an environment variable (DEVLIFE_STORAGE_MODE), the
// user's env file (~/.config/devlife/.env, DEVLIFE_ENV_FILE to move it),
// config/storage.properties, the default. The password is only ever read, never
// logged or written to a file by the app.
public record StorageConfig(
        StorageMode mode,
        String host,
        int port,
        String database,
        String user,
        String password,
        // Optional account used only to create the database and the tables.
        String adminUser,
        String adminPassword,
        int apiPort,
        // Appended to the JDBC URL (e.g. "sslMode=REQUIRED").
        String extraParams) {

    public static final Path DEFAULT_FILE = Path.of("config", "storage.properties");

    // The launcher (runtime/devlife.mjs) loads the same file into the environment;
    // reading it here too lets the bridge run on its own with the same settings.
    private static final Map<String, String> ENV_FILE = readEnvFile();

    private static Map<String, String> readEnvFile() {
        Map<String, String> values = new HashMap<>();
        String configured = System.getenv("DEVLIFE_ENV_FILE");
        Path file = configured != null && !configured.isBlank()
                ? Path.of(configured)
                : Path.of(System.getProperty("user.home"), ".config", "devlife", ".env");

        try {
            if (!Files.isRegularFile(file)) {
                return values;
            }

            for (String line : Files.readAllLines(file)) {
                String text = line.strip();

                if (text.isEmpty() || text.startsWith("#") || !text.contains("=")) {
                    continue;
                }

                if (text.startsWith("export ")) {
                    text = text.substring(7).strip();
                }

                int at = text.indexOf('=');
                String value = text.substring(at + 1).strip();

                if (value.length() >= 2 && (value.charAt(0) == '"' || value.charAt(0) == '\'')
                        && value.charAt(value.length() - 1) == value.charAt(0)) {
                    value = value.substring(1, value.length() - 1);
                }

                values.put(text.substring(0, at).strip(), value);
            }
        } catch (IOException | RuntimeException ignored) {
            // An unreadable file is the same as no file: the other sources still apply.
        }

        return values;
    }

    public static StorageConfig load() throws IOException {
        return load(DEFAULT_FILE);
    }

    public static StorageConfig load(Path file) throws IOException {
        Properties properties = new Properties();

        if (Files.isRegularFile(file)) {
            try (InputStream in = Files.newInputStream(file)) {
                properties.load(in);
            }
        }

        return new StorageConfig(
                StorageMode.parse(setting(properties, "storage.mode", null)),
                setting(properties, "mysql.host", "localhost"),
                Integer.parseInt(setting(properties, "mysql.port", "3306")),
                setting(properties, "mysql.database", "devlife"),
                setting(properties, "mysql.user", "devlife"),
                setting(properties, "mysql.password", ""),
                setting(properties, "mysql.admin.user", ""),
                setting(properties, "mysql.admin.password", ""),
                Integer.parseInt(setting(properties, "api.port", "8787")),
                setting(properties, "mysql.params", ""));
    }

    private static String setting(Properties file, String key, String fallback) {
        String property = System.getProperty(key);

        if (property != null) {
            return property;
        }

        String name = "DEVLIFE_" + key.toUpperCase().replace('.', '_');
        String variable = System.getenv(name);

        if (variable != null) {
            return variable;
        }

        if (ENV_FILE.containsKey(name)) {
            return ENV_FILE.get(name);
        }

        return file.getProperty(key, fallback);
    }

    // The URL of the application's database, or of the server alone.
    public String jdbcUrl(boolean withDatabase) {
        StringBuilder url = new StringBuilder("jdbc:mysql://")
                .append(host).append(':').append(port).append('/');

        if (withDatabase) {
            url.append(database);
        }

        // UTC on both ends, so a stored moment reads back as the same moment.
        url.append("?connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true")
                .append("&connectTimeout=3000&socketTimeout=15000&allowPublicKeyRetrieval=true")
                .append("&characterEncoding=UTF-8");

        if (!extraParams.isBlank()) {
            // Accepts "autoReconnect=true&useSSL=false" as well as "?autoReconnect=true&useSSL=false".
            String params = extraParams.strip();

            while (params.startsWith("?") || params.startsWith("&")) {
                params = params.substring(1);
            }

            if (!params.isEmpty()) {
                url.append('&').append(params);
            }
        }

        return url.toString();
    }

    // Where the HTTP bridge listens. Loopback by default (local development); in a container set
    // DEVLIFE_API_HOST=0.0.0.0 so the Service and the probes can reach it.
    public static String bindHost() {
        String property = System.getProperty("api.host");

        if (property != null && !property.isBlank()) {
            return property.strip();
        }

        String variable = System.getenv("DEVLIFE_API_HOST");

        if (variable != null && !variable.isBlank()) {
            return variable.strip();
        }

        String fromFile = ENV_FILE.get("DEVLIFE_API_HOST");

        return fromFile != null && !fromFile.isBlank() ? fromFile.strip() : "127.0.0.1";
    }

    @Override
    public String toString() {
        return "StorageConfig[mode=" + mode.id() + ", mysql=" + user + "@" + host + ":" + port + "/" + database
                + ", password=" + (password.isEmpty() ? "(none)" : "***") + ", apiPort=" + apiPort + "]";
    }
}
