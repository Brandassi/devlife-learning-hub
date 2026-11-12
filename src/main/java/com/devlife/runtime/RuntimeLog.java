package com.devlife.runtime;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

// logs/runtime.log: what happened to the platform, one line per event, shared by
// the bridge (this class) and the launcher (runtime/devlife.mjs), which append
// the same format. Startup, shutdown, authentication errors, database failures,
// recoveries, reconnects and health transitions go here. Never a password, never
// a token. Writing can never break the platform: a failure to log is ignored.
//
//   2026-11-12T12:31:07.123Z WARN  bridge   database-down        MySQL is unreachable: ...
public final class RuntimeLog {

    private static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final Object LOCK = new Object();

    private RuntimeLog() {
    }

    public static Path file() {
        String configured = System.getProperty("runtime.log", System.getenv("DEVLIFE_RUNTIME_LOG"));

        return Path.of(configured == null || configured.isBlank() ? "logs/runtime.log" : configured);
    }

    public static void info(String event, String message) {
        write("INFO", event, message);
    }

    public static void warn(String event, String message) {
        write("WARN", event, message);
    }

    public static void error(String event, String message) {
        write("ERROR", event, message);
    }

    static String line(Instant at, String level, String event, String message) {
        return String.format("%s %-5s bridge   %-20s %s%n", at.truncatedTo(ChronoUnit.MILLIS), level, event,
                String.valueOf(message).replaceAll("\\s*\\R\\s*", " "));
    }

    private static void write(String level, String event, String message) {
        String text = line(Instant.now(), level, event, message);

        synchronized (LOCK) {
            try {
                Path file = file();

                if (file.getParent() != null) {
                    Files.createDirectories(file.getParent());
                }

                if (Files.exists(file) && Files.size(file) > MAX_BYTES) {
                    Files.move(file, file.resolveSibling(file.getFileName() + ".1"),
                            StandardCopyOption.REPLACE_EXISTING);
                }

                Files.writeString(file, text, StandardCharsets.UTF_8, StandardOpenOption.CREATE,
                        StandardOpenOption.APPEND);
            } catch (IOException | RuntimeException ignored) {
                // The log is a help, not a dependency.
            }
        }
    }
}
