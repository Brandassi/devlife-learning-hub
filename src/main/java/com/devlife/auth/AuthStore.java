package com.devlife.auth;

import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.SqlErrors;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

// The accounts and sessions in MySQL, over JDBC. Like the learner's storage,
// each operation borrows a connection from the shared pool. Nothing here decides who may
// do what: that is AuthService. This only keeps the rules the database can keep
// by itself (unique usernames, one bootstrap administrator, never zero active
// administrators).
public final class AuthStore {

    private static final String USER_COLUMNS =
            "id, first_name, last_name, username, phone, email, role, status, created_by,"
                    + " created_at, updated_at, last_login_at";

    public record NewUser(String firstName, String lastName, String username, String phone, String email,
            String passwordHash, Role role, String createdBy) {
    }

    // What an update may change; null leaves a field as it is.
    public record Modification(String firstName, String lastName, String phone, String email,
            Role role, AccountStatus status, String passwordHash, boolean revokeSessions) {

        public Modification(String firstName, String lastName, String phone, String email,
                Role role, AccountStatus status, String passwordHash) {
            this(firstName, lastName, phone, email, role, status, passwordHash, true);
        }

        boolean endsSessions() {
            return revokeSessions && (role != null || status != null || passwordHash != null);
        }
    }

    public record Credentials(AuthUser user, String passwordHash) {
    }

    public record SessionRecord(String id, String deviceId, boolean remember, LocalDateTime lastSeenAt,
            LocalDateTime expiresAt, LocalDateTime revokedAt, AuthUser user) {
    }

    private final StorageConfig config;
    private final ConnectionPool pool;

    public AuthStore(StorageConfig config, ConnectionPool pool) {
        this.config = config;
        this.pool = pool;
        ensureRoleConstraint();
    }

    private void ensureRoleConstraint() {
        try (Connection db = connect(); java.sql.Statement s = db.createStatement()) {
            try {
                s.execute("ALTER TABLE users DROP CHECK chk_users_role");
            } catch (SQLException ignored) {
                // Constraint may not exist yet.
            }
            try {
                s.execute("ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('ADMIN', 'MANAGER', 'MODERATOR', 'STUDENT'))");
            } catch (SQLException ignored) {
                // Ignore if already updated or unsupported.
            }
            try {
                s.execute("CREATE TABLE IF NOT EXISTS manager_feedbacks ("
                        + " id VARCHAR(64) PRIMARY KEY,"
                        + " student_id CHAR(36) NOT NULL,"
                        + " manager_id CHAR(36) NOT NULL,"
                        + " goal VARCHAR(255) NOT NULL,"
                        + " notes TEXT,"
                        + " student_reply TEXT NULL,"
                        + " student_ack_at DATETIME(3) NULL,"
                        + " sprint_tag VARCHAR(64),"
                        + " feedback_type VARCHAR(32) DEFAULT 'MENTORSHIP',"
                        + " status VARCHAR(32) DEFAULT 'ACTIVE',"
                        + " created_at DATETIME(3) NOT NULL,"
                        + " updated_at DATETIME(3) NOT NULL,"
                        + " KEY ix_fb_student_status (student_id, status, updated_at),"
                        + " CONSTRAINT fk_fb_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,"
                        + " CONSTRAINT fk_fb_manager FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB");
            } catch (SQLException ignored) {
                // Ignore if already created.
            }
            try {
                s.execute("ALTER TABLE manager_feedbacks ADD COLUMN student_reply TEXT NULL AFTER notes");
            } catch (SQLException ignored) {
            }
            try {
                s.execute("ALTER TABLE manager_feedbacks ADD COLUMN student_ack_at DATETIME(3) NULL AFTER student_reply");
            } catch (SQLException ignored) {
            }
            try {
                s.execute("ALTER TABLE manager_feedbacks ADD COLUMN feedback_type VARCHAR(32) DEFAULT 'MENTORSHIP' AFTER sprint_tag");
            } catch (SQLException ignored) {
            }
        } catch ( Exception ignored) {
            // Best-effort schema migration on startup.
        }
    }

    static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MILLIS);
    }

    Connection connect() throws StorageException {
        return pool.get();
    }

    StorageException translate(SQLException e) {
        if (e.getErrorCode() == 1062) {
            String message = String.valueOf(e.getMessage());

            if (message.contains("uq_users_username")) {
                return new StorageException(StorageErrorCode.CONFLICT, "Este nome de usuário já está em uso.", "username");
            }

            if (message.contains("uq_users_email")) {
                return new StorageException(StorageErrorCode.CONFLICT, "Este e-mail já está em uso.", "email");
            }

            if (message.contains("uq_users_bootstrap")) {
                return new StorageException(StorageErrorCode.BOOTSTRAP_UNAVAILABLE,
                        "O administrador inicial já existe.");
            }
        }

        return SqlErrors.translate(e, config);
    }

    // Users ---------------------------------------------------------------------------

    // What the runtime watchdog reads: it proves the account tables answer, and
    // gives the platform health its numbers. Read-only.
    public record AccountCensus(long users, long activeSessions) {
    }

    public record DeviceCensus(long devices, long activeDevices) {
    }

    private long count(String sql, Object... values) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) {
                q.setObject(i + 1, values[i]);
            }

            try (ResultSet rows = q.executeQuery()) {
                return rows.next() ? rows.getLong(1) : 0;
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public AccountCensus accountCensus() throws StorageException {
        return new AccountCensus(
                count("SELECT COUNT(*) FROM users"),
                count("SELECT COUNT(*) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > ?", now()));
    }

    // The device registry is the set of devices (each one belongs to one owner: a browser used by two
    // people is two devices).
    public DeviceCensus deviceCensus() throws StorageException {
        LocalDateTime now = now();

        return new DeviceCensus(
                count("SELECT COUNT(*) FROM devices"),
                count("SELECT COUNT(DISTINCT user_id, device_id) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > ?"
                        + " AND last_seen_at > ? AND device_id IS NOT NULL", now, now.minusMinutes(15)));
    }

    private static AuthUser user(ResultSet row) throws SQLException {
        return new AuthUser(
                row.getString("id"),
                row.getString("first_name"),
                row.getString("last_name"),
                row.getString("username"),
                row.getString("phone"),
                row.getString("email"),
                Role.valueOf(row.getString("role")),
                AccountStatus.valueOf(row.getString("status")),
                row.getString("created_by"),
                row.getObject("created_at", LocalDateTime.class),
                row.getObject("updated_at", LocalDateTime.class),
                row.getObject("last_login_at", LocalDateTime.class));
    }

    public long countAdministrators() throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "SELECT COUNT(*) FROM users WHERE role = 'ADMIN'"); ResultSet rows = q.executeQuery()) {
            rows.next();
            return rows.getLong(1);
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public Optional<Credentials> findByIdentifier(String identifier) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "SELECT " + USER_COLUMNS + ", password_hash FROM users WHERE username = ? OR email = ? LIMIT 1")) {
            q.setString(1, identifier);
            q.setString(2, identifier);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next()
                        ? Optional.of(new Credentials(user(rows), rows.getString("password_hash")))
                        : Optional.empty();
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public Optional<AuthUser> findById(String id) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "SELECT " + USER_COLUMNS + " FROM users WHERE id = ?")) {
            q.setString(1, id);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next() ? Optional.of(user(rows)) : Optional.empty();
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    private static final String INSERT_COLUMNS =
            "id, first_name, last_name, username, phone, email, password_hash, role, status,"
                    + " bootstrap_slot, created_by, created_at, updated_at";

    private void bind(PreparedStatement q, String id, NewUser user, LocalDateTime at, Integer slot)
            throws SQLException {
        q.setString(1, id);
        q.setString(2, user.firstName());
        q.setString(3, user.lastName());
        q.setString(4, user.username());
        q.setString(5, user.phone());
        q.setString(6, user.email());
        q.setString(7, user.passwordHash());
        q.setString(8, user.role().name());
        q.setString(9, AccountStatus.ACTIVE.name());
        q.setObject(10, slot);
        q.setString(11, user.createdBy());
        q.setObject(12, at);
        q.setObject(13, at);
    }

    public AuthUser insert(NewUser user) throws StorageException {
        ensureRoleConstraint();
        String id = UUID.randomUUID().toString();

        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "INSERT INTO users (" + INSERT_COLUMNS + ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")) {
            bind(q, id, user, now(), null);
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }

        return findById(id).orElseThrow();
    }

    // Creates the bootstrap administrator in one statement that refuses when any
    // administrator exists, so two requests at once cannot make two. Empty: closed.
    public Optional<AuthUser> insertBootstrap(NewUser user) throws StorageException {
        String id = UUID.randomUUID().toString();

        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "INSERT INTO users (" + INSERT_COLUMNS + ") SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? FROM DUAL"
                        + " WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN')")) {
            bind(q, id, user, now(), 1);

            if (q.executeUpdate() == 0) {
                return Optional.empty();
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findById(id);
    }

    private static String like(String text) {
        return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }

    public List<AuthUser> search(String text, Role role, AccountStatus status) throws StorageException {
        StringBuilder sql = new StringBuilder("SELECT " + USER_COLUMNS + " FROM users WHERE 1 = 1");
        List<String> values = new ArrayList<>();

        if (text != null && !text.isBlank()) {
            sql.append(" AND (CONCAT(first_name, ' ', last_name) LIKE ? OR username LIKE ? OR email LIKE ?)");

            for (int i = 0; i < 3; i++) {
                values.add(like(text.trim()));
            }
        }

        if (role != null) {
            sql.append(" AND role = ?");
            values.add(role.name());
        }

        if (status != null) {
            sql.append(" AND status = ?");
            values.add(status.name());
        }

        sql.append(" ORDER BY created_at, username LIMIT 500");

        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(sql.toString())) {
            for (int i = 0; i < values.size(); i++) {
                q.setString(i + 1, values.get(i));
            }

            try (ResultSet rows = q.executeQuery()) {
                List<AuthUser> users = new ArrayList<>();

                while (rows.next()) {
                    users.add(user(rows));
                }

                return users;
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // Applies a change in one transaction. Whatever the change, the platform keeps at
    // least one active administrator; a new role, status or password ends the
    // user's sessions, so it takes effect at once, on every device.
    public AuthUser modify(String id, Modification change) throws StorageException {
        ensureRoleConstraint();
        try (Connection db = connect()) {
            db.setAutoCommit(false);

            try {
                List<String> activeAdministrators = new ArrayList<>();

                try (PreparedStatement q = db.prepareStatement(
                        "SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' FOR UPDATE");
                        ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        activeAdministrators.add(rows.getString(1));
                    }
                }

                AuthUser current;

                try (PreparedStatement q = db.prepareStatement(
                        "SELECT " + USER_COLUMNS + " FROM users WHERE id = ? FOR UPDATE")) {
                    q.setString(1, id);

                    try (ResultSet rows = q.executeQuery()) {
                        if (!rows.next()) {
                            throw new StorageException(StorageErrorCode.NOT_FOUND, "Usuário não encontrado.");
                        }

                        current = user(rows);
                    }
                }

                Role role = change.role() == null ? current.role() : change.role();
                AccountStatus status = change.status() == null ? current.status() : change.status();
                boolean lastAdministrator = activeAdministrators.size() == 1 && activeAdministrators.contains(id);

                if (lastAdministrator && (role != Role.ADMIN || status != AccountStatus.ACTIVE)) {
                    throw new StorageException(StorageErrorCode.CONFLICT,
                            "É preciso manter pelo menos um administrador ativo.");
                }

                LocalDateTime at = now();

                try (PreparedStatement q = db.prepareStatement(
                        "UPDATE users SET first_name = ?, last_name = ?, phone = ?, email = ?, role = ?, status = ?,"
                                + " password_hash = COALESCE(?, password_hash), updated_at = ? WHERE id = ?")) {
                    q.setString(1, change.firstName() == null ? current.firstName() : change.firstName());
                    q.setString(2, change.lastName() == null ? current.lastName() : change.lastName());
                    q.setString(3, change.phone() == null ? current.phone() : change.phone());
                    q.setString(4, change.email() == null ? current.email() : change.email());
                    q.setString(5, role.name());
                    q.setString(6, status.name());
                    q.setString(7, change.passwordHash());
                    q.setObject(8, at);
                    q.setString(9, id);
                    q.executeUpdate();
                }

                if (change.endsSessions()) {
                    revokeAll(db, id, at);
                }

                db.commit();
            } catch (SQLException | StorageException | RuntimeException e) {
                try {
                    db.rollback();
                } catch (SQLException ignored) {
                    // The original failure is the one worth reporting.
                }

                if (e instanceof SQLException sql) {
                    throw translate(sql);
                }

                if (e instanceof StorageException storage) {
                    throw storage;
                }

                throw (RuntimeException) e;
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findById(id).orElseThrow();
    }

    private static final String[] USER_OWNED_TABLES = {
        "auth_sessions",
        "review_history",
        "review_schedule",
        "progress",
        "timeline_events",
        "exercise_attempts",
        "mastery",
        "xp_history",
        "notes",
        "sync_events",
        "conflict_records",
        "sync_cursors",
        "sync_records",
        "sync_changes",
        "sync_ops",
        "learning_events"
    };

    public AuthUser delete(String id) throws StorageException {
        ensureRoleConstraint();

        try (Connection db = connect()) {
            db.setAutoCommit(false);

            try {
                List<String> activeAdministrators = new ArrayList<>();

                try (PreparedStatement q = db.prepareStatement(
                        "SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' FOR UPDATE");
                        ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        activeAdministrators.add(rows.getString(1));
                    }
                }

                AuthUser current;

                try (PreparedStatement q = db.prepareStatement(
                        "SELECT " + USER_COLUMNS + " FROM users WHERE id = ? FOR UPDATE")) {
                    q.setString(1, id);

                    try (ResultSet rows = q.executeQuery()) {
                        if (!rows.next()) {
                            throw new StorageException(StorageErrorCode.NOT_FOUND, "Usuário não encontrado.");
                        }

                        current = user(rows);
                    }
                }

                boolean lastAdministrator = activeAdministrators.size() == 1 && activeAdministrators.contains(id);

                if (lastAdministrator) {
                    throw new StorageException(StorageErrorCode.CONFLICT,
                            "É preciso manter pelo menos um administrador ativo.");
                }

                for (String table : USER_OWNED_TABLES) {
                    try (PreparedStatement q = db.prepareStatement("DELETE FROM " + table + " WHERE user_id = ?")) {
                        q.setString(1, id);
                        q.executeUpdate();
                    } catch (SQLException ignored) {
                        // Table may not exist in older schemas.
                    }
                }

                try (PreparedStatement q = db.prepareStatement("DELETE FROM manager_feedbacks WHERE student_id = ? OR manager_id = ?")) {
                    q.setString(1, id);
                    q.setString(2, id);
                    q.executeUpdate();
                } catch (SQLException ignored) {
                }

                try (PreparedStatement q = db.prepareStatement("DELETE FROM device_sync_state WHERE owner_user_id = ?")) {
                    q.setString(1, id);
                    q.executeUpdate();
                } catch (SQLException ignored) {
                }

                try (PreparedStatement q = db.prepareStatement("DELETE FROM devices WHERE owner_user_id = ?")) {
                    q.setString(1, id);
                    q.executeUpdate();
                } catch (SQLException ignored) {
                }

                try (PreparedStatement q = db.prepareStatement("UPDATE users SET created_by = NULL WHERE created_by = ?")) {
                    q.setString(1, id);
                    q.executeUpdate();
                }

                try (PreparedStatement q = db.prepareStatement("DELETE FROM users WHERE id = ?")) {
                    q.setString(1, id);
                    q.executeUpdate();
                }

                db.commit();
                return current;
            } catch (SQLException | StorageException | RuntimeException e) {
                try {
                    db.rollback();
                } catch (SQLException ignored) {
                }

                if (e instanceof SQLException sql) {
                    throw translate(sql);
                }

                if (e instanceof StorageException storage) {
                    throw storage;
                }

                throw (RuntimeException) e;
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public void touchLogin(String userId) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "UPDATE users SET last_login_at = ? WHERE id = ?")) {
            q.setObject(1, now());
            q.setString(2, userId);
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    // Sessions ------------------------------------------------------------------------

    // Opens a session for a user. The device it comes from becomes (or stays) that user's device in the
    // same transaction, so a session is never bound to a device its own user does not own: the same
    // browser used by two people is two devices, one per owner.
    public String createSession(String tokenHash, String userId, String deviceId, String deviceName,
            String userAgent, boolean remember, LocalDateTime expiresAt) throws StorageException {
        String id = UUID.randomUUID().toString();
        LocalDateTime at = now();

        try (Connection db = connect()) {
            db.setAutoCommit(false);

            try {
                if (deviceId != null) {
                    registerDevice(db, userId, deviceId, deviceName, userAgent, at);
                }

                insertSession(db, id, tokenHash, userId, deviceId, userAgent, remember, at, expiresAt);
                db.commit();
            } catch (SQLException e) {
                db.rollback();
                throw e;
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return id;
    }

    private static void registerDevice(Connection db, String userId, String deviceId, String name, String userAgent,
            LocalDateTime at) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO devices (owner_user_id, id, name, user_agent, first_seen_at, last_seen_at)"
                        + " VALUES (?,?,?,?,?,?) AS fresh ON DUPLICATE KEY UPDATE"
                        + " name = IF(fresh.name = '', devices.name, fresh.name),"
                        + " user_agent = COALESCE(fresh.user_agent, devices.user_agent), last_seen_at = fresh.last_seen_at")) {
            q.setString(1, userId);
            q.setString(2, deviceId);
            q.setString(3, name == null ? "" : name);
            q.setString(4, userAgent);
            q.setObject(5, at);
            q.setObject(6, at);
            q.executeUpdate();
        }
    }

    private static void insertSession(Connection db, String id, String tokenHash, String userId, String deviceId,
            String userAgent, boolean remember, LocalDateTime at, LocalDateTime expiresAt) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO auth_sessions (id, token_hash, user_id, device_id, user_agent, remember,"
                        + " created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?)")) {
            q.setString(1, id);
            q.setString(2, tokenHash);
            q.setString(3, userId);
            q.setString(4, deviceId);
            q.setString(5, userAgent);
            q.setBoolean(6, remember);
            q.setObject(7, at);
            q.setObject(8, at);
            q.setObject(9, expiresAt);
            q.executeUpdate();
        }
    }

    public Optional<SessionRecord> findSession(String tokenHash) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "SELECT s.id AS session_id, s.device_id, s.remember, s.last_seen_at AS seen_at,"
                        + " s.expires_at AS session_expires, s.revoked_at, u.id, u.first_name, u.last_name, u.username,"
                        + " u.phone, u.email, u.role, u.status, u.created_by, u.created_at, u.updated_at, u.last_login_at"
                        + " FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?")) {
            q.setString(1, tokenHash);

            try (ResultSet rows = q.executeQuery()) {
                if (!rows.next()) {
                    return Optional.empty();
                }

                return Optional.of(new SessionRecord(
                        rows.getString("session_id"),
                        rows.getString("device_id"),
                        rows.getBoolean("remember"),
                        rows.getObject("seen_at", LocalDateTime.class),
                        rows.getObject("session_expires", LocalDateTime.class),
                        rows.getObject("revoked_at", LocalDateTime.class),
                        user(rows)));
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public void touchSession(String sessionId) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "UPDATE auth_sessions s LEFT JOIN devices d ON d.owner_user_id = s.user_id AND d.id = s.device_id"
                        + " SET s.last_seen_at = ?, d.last_seen_at = ? WHERE s.id = ?")) {
            LocalDateTime at = now();

            q.setObject(1, at);
            q.setObject(2, at);
            q.setString(3, sessionId);
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public void revokeSession(String sessionId) throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")) {
            q.setObject(1, now());
            q.setString(2, sessionId);
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    private static void revokeAll(Connection db, String userId, LocalDateTime at) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")) {
            q.setObject(1, at);
            q.setString(2, userId);
            q.executeUpdate();
        }
    }

    public record ManagerFeedback(
            String id,
            String studentId,
            String managerId,
            String managerName,
            String goal,
            String notes,
            String studentReply,
            LocalDateTime studentAckAt,
            String sprintTag,
            String feedbackType,
            String status,
            LocalDateTime createdAt,
            LocalDateTime updatedAt) {

        public com.fasterxml.jackson.databind.node.ObjectNode toJson() {
            com.fasterxml.jackson.databind.node.ObjectNode node =
                    com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
            node.put("id", id);
            node.put("studentId", studentId);
            node.put("managerId", managerId);
            node.put("managerName", managerName);
            node.put("goal", goal);
            node.put("notes", notes == null ? "" : notes);
            node.put("studentReply", studentReply == null ? "" : studentReply);
            if (studentAckAt == null) {
                node.putNull("studentAckAt");
            } else {
                node.put("studentAckAt", AuthUser.iso(studentAckAt));
            }
            node.put("sprintTag", sprintTag == null ? "" : sprintTag);
            node.put("feedbackType", feedbackType == null ? "MENTORSHIP" : feedbackType);
            node.put("status", status);
            String alignmentStatus = (studentReply != null && !studentReply.isBlank())
                    ? "EM_DISCUSSAO"
                    : (studentAckAt != null ? "CIENTE" : "NOVO");
            node.put("alignmentStatus", alignmentStatus);
            node.put("createdAt", AuthUser.iso(createdAt));
            node.put("updatedAt", AuthUser.iso(updatedAt));
            return node;
        }
    }

    private static final String FEEDBACK_SELECT =
            "SELECT f.id, f.student_id, f.manager_id, CONCAT(m.first_name, ' ', m.last_name) AS manager_name,"
                    + " f.goal, f.notes, f.student_reply, f.student_ack_at, f.sprint_tag, f.feedback_type,"
                    + " f.status, f.created_at, f.updated_at"
                    + " FROM manager_feedbacks f"
                    + " LEFT JOIN users m ON m.id = f.manager_id";

    private static ManagerFeedback mapFeedback(ResultSet rows) throws SQLException {
        return new ManagerFeedback(
                rows.getString("id"),
                rows.getString("student_id"),
                rows.getString("manager_id"),
                rows.getString("manager_name") == null ? "Gestão DevLife" : rows.getString("manager_name").trim(),
                rows.getString("goal"),
                rows.getString("notes"),
                rows.getString("student_reply"),
                rows.getObject("student_ack_at", LocalDateTime.class),
                rows.getString("sprint_tag"),
                rows.getString("feedback_type"),
                rows.getString("status"),
                rows.getObject("created_at", LocalDateTime.class),
                rows.getObject("updated_at", LocalDateTime.class));
    }

    public Optional<ManagerFeedback> findFeedbackById(String id) throws StorageException {
        ensureRoleConstraint();

        try (Connection db = connect();
                PreparedStatement q = db.prepareStatement(FEEDBACK_SELECT + " WHERE f.id = ? LIMIT 1")) {
            q.setString(1, id);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next() ? Optional.of(mapFeedback(rows)) : Optional.empty();
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public Optional<ManagerFeedback> findActiveFeedback(String studentId) throws StorageException {
        ensureRoleConstraint();

        try (Connection db = connect();
                PreparedStatement q = db.prepareStatement(
                        FEEDBACK_SELECT
                                + " WHERE f.student_id = ? AND f.status != 'ARCHIVED'"
                                + " ORDER BY f.created_at DESC, f.updated_at DESC LIMIT 1")) {
            q.setString(1, studentId);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next() ? Optional.of(mapFeedback(rows)) : Optional.empty();
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public List<ManagerFeedback> listFeedbackHistory(String studentId) throws StorageException {
        ensureRoleConstraint();

        try (Connection db = connect();
                PreparedStatement q = db.prepareStatement(
                        FEEDBACK_SELECT
                                + " WHERE f.student_id = ?"
                                + " ORDER BY f.created_at DESC, f.updated_at DESC LIMIT 100")) {
            q.setString(1, studentId);

            try (ResultSet rows = q.executeQuery()) {
                List<ManagerFeedback> items = new ArrayList<>();
                while (rows.next()) {
                    items.add(mapFeedback(rows));
                }
                return items;
            }
        } catch (SQLException e) {
            throw translate(e);
        }
    }

    public ManagerFeedback saveFeedback(
            String studentId,
            String managerId,
            String goal,
            String notes,
            String sprintTag) throws StorageException {
        ensureRoleConstraint();
        LocalDateTime at = now();
        String id = UUID.randomUUID().toString();

        try (Connection db = connect()) {
            db.setAutoCommit(false);

            try {
                try (PreparedStatement deactivate = db.prepareStatement(
                        "UPDATE manager_feedbacks SET status = 'ARCHIVED', updated_at = ?"
                                + " WHERE student_id = ? AND status != 'ARCHIVED'")) {
                    deactivate.setObject(1, at);
                    deactivate.setString(2, studentId);
                    deactivate.executeUpdate();
                }

                try (PreparedStatement insert = db.prepareStatement(
                        "INSERT INTO manager_feedbacks (id, student_id, manager_id, goal, notes, sprint_tag, feedback_type, status, created_at, updated_at)"
                                + " VALUES (?,?,?,?,?,?,'MENTORSHIP','ACTIVE',?,?)")) {
                    insert.setString(1, id);
                    insert.setString(2, studentId);
                    insert.setString(3, managerId);
                    insert.setString(4, goal);
                    insert.setString(5, notes == null ? "" : notes);
                    insert.setString(6, sprintTag == null ? "" : sprintTag);
                    insert.setObject(7, at);
                    insert.setObject(8, at);
                    insert.executeUpdate();
                }

                db.commit();
            } catch (SQLException e) {
                db.rollback();
                throw e;
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findFeedbackById(id).orElseThrow();
    }

    public ManagerFeedback acknowledgeFeedback(String id) throws StorageException {
        ensureRoleConstraint();
        LocalDateTime at = now();

        try (Connection db = connect();
                PreparedStatement q = db.prepareStatement(
                        "UPDATE manager_feedbacks SET student_ack_at = COALESCE(student_ack_at, ?), updated_at = ? WHERE id = ?")) {
            q.setObject(1, at);
            q.setObject(2, at);
            q.setString(3, id);
            if (q.executeUpdate() == 0) {
                throw new StorageException(StorageErrorCode.NOT_FOUND, "Direcionamento não encontrado.");
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findFeedbackById(id).orElseThrow();
    }

    public ManagerFeedback replyToFeedback(String id, String reply) throws StorageException {
        ensureRoleConstraint();
        LocalDateTime at = now();

        try (Connection db = connect();
                PreparedStatement q = db.prepareStatement(
                        "UPDATE manager_feedbacks SET student_reply = ?, student_ack_at = COALESCE(student_ack_at, ?), updated_at = ? WHERE id = ?")) {
            q.setString(1, reply);
            q.setObject(2, at);
            q.setObject(3, at);
            q.setString(4, id);
            if (q.executeUpdate() == 0) {
                throw new StorageException(StorageErrorCode.NOT_FOUND, "Direcionamento não encontrado.");
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findFeedbackById(id).orElseThrow();
    }

    public ManagerFeedback setFeedbackStatus(String id, String status) throws StorageException {
        ensureRoleConstraint();
        LocalDateTime at = now();

        if ("ACKNOWLEDGED".equalsIgnoreCase(status) || "CIENTE".equalsIgnoreCase(status)) {
            return acknowledgeFeedback(id);
        }

        ManagerFeedback current = findFeedbackById(id)
                .orElseThrow(() -> new StorageException(StorageErrorCode.NOT_FOUND, "Direcionamento não encontrado."));

        try (Connection db = connect()) {
            db.setAutoCommit(false);
            try {
                if ("ACTIVE".equalsIgnoreCase(status)) {
                    try (PreparedStatement archiveOthers = db.prepareStatement(
                            "UPDATE manager_feedbacks SET status = 'ARCHIVED', updated_at = ? WHERE student_id = ? AND id != ?")) {
                        archiveOthers.setObject(1, at);
                        archiveOthers.setString(2, current.studentId());
                        archiveOthers.setString(3, id);
                        archiveOthers.executeUpdate();
                    }
                }
                try (PreparedStatement q = db.prepareStatement(
                        "UPDATE manager_feedbacks SET status = ?, updated_at = ? WHERE id = ?")) {
                    q.setString(1, status.toUpperCase(java.util.Locale.ROOT));
                    q.setObject(2, at);
                    q.setString(3, id);
                    q.executeUpdate();
                }
                db.commit();
            } catch (SQLException e) {
                db.rollback();
                throw e;
            }
        } catch (SQLException e) {
            throw translate(e);
        }

        return findFeedbackById(id).orElseThrow();
    }

    // Forgets sessions that ended a month ago; the recent ones stay for the audit.
    public void purgeOldSessions() throws StorageException {
        try (Connection db = connect(); PreparedStatement q = db.prepareStatement(
                "DELETE FROM auth_sessions WHERE expires_at < ?")) {
            q.setObject(1, now().minusDays(30));
            q.executeUpdate();
        } catch (SQLException e) {
            throw translate(e);
        }
    }
}
