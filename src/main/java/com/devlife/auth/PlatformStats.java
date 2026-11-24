package com.devlife.auth;

import com.devlife.persistence.MySqlStorageProvider;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;

// What the platform shows its administrators: how many users, which devices are
// in use, what the learners have produced, in totals: never one person's own events. Read-only; it never changes anything.
final class PlatformStats {

    // A device counts as active when one of its sessions was seen this recently.
    static final int ACTIVE_MINUTES = 15;

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private final AuthStore store;

    PlatformStats(AuthStore store) {
        this.store = store;
    }

    private long scalar(Connection db, String sql, Object... values) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) {
                q.setObject(i + 1, values[i]);
            }

            try (ResultSet rows = q.executeQuery()) {
                return rows.next() ? rows.getLong(1) : 0;
            }
        }
    }

    ObjectNode summary() throws StorageException {
        LocalDateTime now = AuthStore.now();

        try (Connection db = store.connect()) {
            ObjectNode users = JSON.objectNode();

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT COUNT(*), COALESCE(SUM(role = 'STUDENT'), 0), COALESCE(SUM(role = 'ADMIN'), 0),"
                            + " COALESCE(SUM(role = 'MODERATOR'), 0),"
                            + " COALESCE(SUM(status = 'ACTIVE'), 0), COALESCE(SUM(status = 'DISABLED'), 0) FROM users");
                    ResultSet rows = q.executeQuery()) {
                rows.next();
                users.put("total", rows.getLong(1));
                users.put("students", rows.getLong(2));
                users.put("administrators", rows.getLong(3));
                users.put("moderators", rows.getLong(4));
                users.put("active", rows.getLong(5));
                users.put("disabled", rows.getLong(6));
            }

            ObjectNode body = JSON.objectNode();

            body.set("users", users);
            body.put("activeSessions", scalar(db,
                    "SELECT COUNT(*) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > ?", now));
            body.put("activeDevices", scalar(db,
                    "SELECT COUNT(DISTINCT user_id, device_id) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > ?"
                            + " AND last_seen_at > ? AND device_id IS NOT NULL", now, now.minusMinutes(ACTIVE_MINUTES)));

            ObjectNode learning = JSON.objectNode();
            try (PreparedStatement q = db.prepareStatement(
                    "SELECT COALESCE(SUM(p.status = 'COMPLETED'), 0), COALESCE(SUM(p.status = 'IN_PROGRESS'), 0)"
                            + " FROM progress p JOIN users u ON u.id = p.user_id WHERE u.role = 'STUDENT'");
                    ResultSet rows = q.executeQuery()) {
                rows.next();
                learning.put("completedLessons", rows.getLong(1));
                learning.put("inProgressLessons", rows.getLong(2));
            }
            body.set("learning", learning);

            ArrayNode studentsProgress = body.putArray("studentsProgress");
            try (PreparedStatement q = db.prepareStatement(
                    "SELECT u.id, COALESCE(SUM(p.status = 'COMPLETED'), 0) AS completed,"
                            + " COALESCE(SUM(p.status = 'IN_PROGRESS'), 0) AS in_progress"
                            + " FROM users u LEFT JOIN progress p ON p.user_id = u.id"
                            + " GROUP BY u.id")) {
                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode item = studentsProgress.addObject();
                        item.put("userId", rows.getString("id"));
                        item.put("completedLessons", rows.getLong("completed"));
                        item.put("inProgressLessons", rows.getLong("in_progress"));
                    }
                }
            }

            return body;
        } catch (SQLException e) {
            throw store.translate(e);
        }
    }

    ObjectNode userProgress(String userId) throws StorageException {
        ObjectNode body = JSON.objectNode();
        body.put("userId", userId);
        String lastConceptId = null;
        ObjectNode concepts = body.putObject("concepts");
        ObjectNode exerciseAttempts = body.putObject("exerciseAttempts");

        try (Connection db = store.connect()) {
            try (PreparedStatement q = db.prepareStatement(
                    "SELECT concept_id, current_seconds, duration_seconds, watched_percent, status, is_last_played"
                            + " FROM progress WHERE user_id = ?")) {
                q.setString(1, userId);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        String conceptId = rows.getString("concept_id");
                        ObjectNode record = concepts.putObject(conceptId);
                        record.put("currentTime", rows.getDouble("current_seconds"));
                        record.put("duration", rows.getDouble("duration_seconds"));
                        record.put("watchedPercent", rows.getDouble("watched_percent"));
                        record.put("status", rows.getString("status"));
                        if (rows.getBoolean("is_last_played")) {
                            lastConceptId = conceptId;
                        }
                    }
                }
            }

            if (lastConceptId == null) {
                body.putNull("lastConceptId");
            } else {
                body.put("lastConceptId", lastConceptId);
            }

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT exercise_id, concept_id, correct, attempts, score, last_answer, last_attempt_at"
                            + " FROM exercise_attempts WHERE user_id = ? ORDER BY exercise_id")) {
                q.setString(1, userId);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        String exerciseId = rows.getString("exercise_id");
                        ObjectNode attempt = exerciseAttempts.putObject(exerciseId);
                        String cId = rows.getString("concept_id");
                        if (cId != null) {
                            attempt.put("conceptId", cId);
                        }
                        attempt.put("correct", rows.getBoolean("correct"));
                        attempt.put("attempts", rows.getInt("attempts"));
                        attempt.put("score", rows.getDouble("score"));
                        attempt.put("lastAnswer", rows.getString("last_answer"));
                        LocalDateTime lastAt = rows.getObject("last_attempt_at", LocalDateTime.class);
                        if (lastAt != null) {
                            attempt.put("lastAttemptAt", AuthUser.iso(lastAt));
                        }
                    }
                }
            }

            return body;
        } catch (SQLException e) {
            throw store.translate(e);
        }
    }

    ObjectNode analytics() throws StorageException {
        LocalDateTime now = AuthStore.now();

        try (Connection db = store.connect()) {
            ObjectNode body = JSON.objectNode();
            ObjectNode rowsPerTable = body.putObject("rows");

            for (String table : MySqlStorageProvider.TABLES) {
                rowsPerTable.put(table, scalar(db, "SELECT COUNT(*) FROM " + table));
            }

            body.put("completedConcepts", scalar(db, "SELECT COUNT(*) FROM progress WHERE status = 'COMPLETED'"));

            ArrayNode days = body.putArray("timelineByDay");

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT DATE(occurred_at) AS day, event_type, COUNT(*) AS total FROM timeline_events"
                            + " WHERE occurred_at >= ? GROUP BY day, event_type ORDER BY day")) {
                q.setObject(1, now.minusDays(14));

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode day = days.addObject();

                        day.put("day", rows.getString("day"));
                        day.put("type", rows.getString("event_type"));
                        day.put("total", rows.getLong("total"));
                    }
                }
            }

            return body;
        } catch (SQLException e) {
            throw store.translate(e);
        }
    }

    // The browsers that have signed in, newest activity first.
    ArrayNode devices() throws StorageException {
        LocalDateTime now = AuthStore.now();

        try (Connection db = store.connect(); PreparedStatement q = db.prepareStatement(
                "SELECT s.id, s.device_id, s.user_agent, s.created_at, s.last_seen_at, s.expires_at, s.revoked_at,"
                        + " u.id AS user_id, u.username, u.role FROM auth_sessions s JOIN users u ON u.id = s.user_id"
                        + " WHERE s.last_seen_at >= ? ORDER BY s.last_seen_at DESC LIMIT 100")) {
            q.setObject(1, now.minusDays(30));

            ArrayNode devices = JSON.arrayNode();

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    LocalDateTime seen = rows.getObject("last_seen_at", LocalDateTime.class);
                    boolean open = rows.getObject("revoked_at") == null
                            && rows.getObject("expires_at", LocalDateTime.class).isAfter(now);
                    ObjectNode device = devices.addObject();

                    device.put("sessionId", rows.getString("id"));
                    device.put("deviceId", rows.getString("device_id"));
                    device.put("userId", rows.getString("user_id"));
                    device.put("username", rows.getString("username"));
                    device.put("role", rows.getString("role"));
                    device.put("userAgent", rows.getString("user_agent"));
                    device.put("startedAt", AuthUser.iso(rows.getObject("created_at", LocalDateTime.class)));
                    device.put("lastSeenAt", AuthUser.iso(seen));
                    device.put("open", open);
                    device.put("active", open && seen.isAfter(now.minusMinutes(ACTIVE_MINUTES)));
                }
            }

            return devices;
        } catch (SQLException e) {
            throw store.translate(e);
        }
    }
}
