package com.devlife.auth;

import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.SqlErrors;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

// What the platform knows about who owns what (Sprint 22), read and written over the
// shared pool:
//
//   sync events        every synchronization the bridge sees, with user, device and session
//   conflict records   the place where conflicts between devices will be kept (nothing writes it yet)
//   statistics         counts for the administrators: owners, devices, sessions
//
// Only counts and metadata leave this class: never the content of a user's learning
// data. Who may see them is decided by AuthService (permissions), as everywhere else.
public final class OwnershipStore {

    public enum ConflictState { DETECTED, RESOLVED, DISMISSED }

    // A conflict between two devices of one user. Foundation only: detection and
    // resolution come with the multi-device synchronization.
    public record ConflictRecord(long id, String userId, String deviceId, LocalDateTime createdAt, ConflictState state) {
    }

    // Owned users: users that own learning data. Owned devices: every registered device (each has exactly
    // one owner). Owned sessions: sessions open now (each has exactly one user).
    public record Census(long ownedUsers, long ownedDevices, long ownedSessions) {
    }

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final String LEARNING_ROWS = "(SELECT COUNT(*) FROM progress p WHERE p.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM timeline_events t WHERE t.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM exercise_attempts a WHERE a.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM review_schedule r WHERE r.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM review_history h WHERE h.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM mastery m WHERE m.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM xp_history x WHERE x.user_id = u.id)"
            + " + (SELECT COUNT(*) FROM notes n WHERE n.user_id = u.id)";

    private final StorageConfig config;
    private final ConnectionPool pool;

    public OwnershipStore(StorageConfig config, ConnectionPool pool) {
        this.config = config;
        this.pool = pool;
    }

    private StorageException translate(SQLException e) {
        return SqlErrors.translate(e, config);
    }

    private static LocalDateTime now() {
        return AuthStore.now();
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

    // Sync events -------------------------------------------------------------------------------

    // One synchronization the bridge saw. operation: "push" (a save) or "pull" (a load); status: "success" or "failed".
    public void recordSync(String userId, String deviceId, String sessionId, String operation, String section,
            String status, int records, String detail) throws StorageException {
        try (Connection db = pool.get(); PreparedStatement q = db.prepareStatement(
                "INSERT INTO sync_events (user_id, device_id, session_id, operation, section, status, records, detail,"
                        + " created_at) VALUES (?,?,?,?,?,?,?,?,?)")) {
            q.setString(1, userId);
            q.setString(2, deviceId);
            q.setString(3, sessionId);
            q.setString(4, operation);
            q.setString(5, section);
            q.setString(6, status);
            q.setInt(7, records);
            q.setString(8, detail == null || detail.length() <= 190 ? detail : detail.substring(0, 190));
            q.setObject(9, now());
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // The trail is an audit, not an archive: three months are kept.
    public int purgeSyncEvents() throws StorageException {
        try (Connection db = pool.get(); PreparedStatement q = db.prepareStatement(
                "DELETE FROM sync_events WHERE created_at < ?")) {
            q.setObject(1, now().minusDays(90));
            return q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // Conflict records (foundation) -------------------------------------------------------------

    public ConflictRecord openConflict(String userId, String deviceId) throws StorageException {
        LocalDateTime at = now();

        try (Connection db = pool.get(); PreparedStatement q = db.prepareStatement(
                "INSERT INTO conflict_records (user_id, device_id, state, created_at) VALUES (?,?,?,?)",
                Statement.RETURN_GENERATED_KEYS)) {
            q.setString(1, userId);
            q.setString(2, deviceId);
            q.setString(3, ConflictState.DETECTED.name());
            q.setObject(4, at);
            q.executeUpdate();

            try (ResultSet keys = q.getGeneratedKeys()) {
                keys.next();
                return new ConflictRecord(keys.getLong(1), userId, deviceId, at, ConflictState.DETECTED);
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public List<ConflictRecord> conflictsOf(String userId) throws StorageException {
        try (Connection db = pool.get(); PreparedStatement q = db.prepareStatement(
                "SELECT id, user_id, device_id, state, created_at FROM conflict_records WHERE user_id = ? ORDER BY id")) {
            q.setString(1, userId);

            try (ResultSet rows = q.executeQuery()) {
                List<ConflictRecord> list = new ArrayList<>();

                while (rows.next()) {
                    list.add(new ConflictRecord(rows.getLong("id"), rows.getString("user_id"),
                            rows.getString("device_id"), rows.getObject("created_at", LocalDateTime.class),
                            ConflictState.valueOf(rows.getString("state"))));
                }

                return list;
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // Statistics ------------------------------------------------------------------------------------

    public Census census() throws StorageException {
        try (Connection db = pool.get()) {
            return new Census(
                    scalar(db, "SELECT COUNT(*) FROM (SELECT user_id FROM progress UNION SELECT user_id FROM timeline_events"
                            + " UNION SELECT user_id FROM exercise_attempts UNION SELECT user_id FROM review_schedule"
                            + " UNION SELECT user_id FROM mastery UNION SELECT user_id FROM xp_history"
                            + " UNION SELECT user_id FROM notes) owners"),
                    scalar(db, "SELECT COUNT(*) FROM devices"),
                    scalar(db, "SELECT COUNT(*) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > ?", now()));
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // For administrators: who owns what, as counts, and the metadata of the latest syncs.
    // Never the content of anybody's learning data.
    public ObjectNode ownership() throws StorageException {
        LocalDateTime now = now();
        Census census = census();

        try (Connection db = pool.get()) {
            ObjectNode body = JSON.objectNode();
            ObjectNode totals = body.putObject("totals");

            totals.put("ownedUsers", census.ownedUsers());
            totals.put("ownedDevices", census.ownedDevices());
            totals.put("ownedSessions", census.ownedSessions());

            ArrayNode users = body.putArray("users");

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT u.id, u.username, u.first_name, u.last_name, u.role, u.status, bootstrap_slot,"
                            + " (SELECT COUNT(*) FROM devices d WHERE d.owner_user_id = u.id) AS devices,"
                            + " (SELECT COUNT(*) FROM auth_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL"
                            + "   AND s.expires_at > ?) AS sessions,"
                            + " (" + LEARNING_ROWS + ") AS records,"
                            + " (SELECT MAX(e.created_at) FROM sync_events e WHERE e.user_id = u.id) AS last_sync"
                            + " FROM users u ORDER BY u.created_at, u.username LIMIT 500")) {
                q.setObject(1, now);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode user = users.addObject();

                        user.put("userId", rows.getString("id"));
                        user.put("username", rows.getString("username"));
                        user.put("name", rows.getString("first_name") + " " + rows.getString("last_name"));
                        user.put("role", rows.getString("role"));
                        user.put("status", rows.getString("status"));
                        user.put("bootstrap", rows.getObject("bootstrap_slot") != null);
                        user.put("devices", rows.getLong("devices"));
                        user.put("sessions", rows.getLong("sessions"));
                        user.put("records", rows.getLong("records"));
                        user.put("lastSyncAt", AuthUser.iso(rows.getObject("last_sync", LocalDateTime.class)));
                    }
                }
            }

            ArrayNode devices = body.putArray("devices");

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT d.owner_user_id, u.username, d.id, d.name, d.user_agent, d.first_seen_at, d.last_seen_at,"
                            + " d.revoked_at, (SELECT COUNT(*) FROM auth_sessions s WHERE s.user_id = d.owner_user_id"
                            + "   AND s.device_id = d.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS open_sessions"
                            + " FROM devices d JOIN users u ON u.id = d.owner_user_id"
                            + " ORDER BY d.last_seen_at DESC LIMIT 200")) {
                q.setObject(1, now);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode device = devices.addObject();

                        device.put("deviceId", rows.getString("id"));
                        device.put("ownerUserId", rows.getString("owner_user_id"));
                        device.put("ownerUsername", rows.getString("username"));
                        device.put("name", rows.getString("name"));
                        device.put("userAgent", rows.getString("user_agent"));
                        device.put("firstSeenAt", AuthUser.iso(rows.getObject("first_seen_at", LocalDateTime.class)));
                        device.put("lastSeenAt", AuthUser.iso(rows.getObject("last_seen_at", LocalDateTime.class)));
                        device.put("revoked", rows.getObject("revoked_at") != null);
                        device.put("openSessions", rows.getLong("open_sessions"));
                    }
                }
            }

            ArrayNode events = body.putArray("recentSyncEvents");

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT e.user_id, u.username, e.device_id, e.session_id, e.operation, e.section, e.status,"
                            + " e.records, e.detail, e.created_at FROM sync_events e JOIN users u ON u.id = e.user_id"
                            + " ORDER BY e.id DESC LIMIT 20");
                    ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    ObjectNode event = events.addObject();

                    event.put("userId", rows.getString("user_id"));
                    event.put("username", rows.getString("username"));
                    event.put("deviceId", rows.getString("device_id"));
                    event.put("sessionId", rows.getString("session_id"));
                    event.put("operation", rows.getString("operation"));
                    event.put("section", rows.getString("section"));
                    event.put("status", rows.getString("status"));
                    event.put("records", rows.getInt("records"));
                    event.put("detail", rows.getString("detail"));
                    event.put("at", AuthUser.iso(rows.getObject("created_at", LocalDateTime.class)));
                }
            }

            return body;
        } catch (SQLException e) {
            throw translate(e);
        }
    }
}
