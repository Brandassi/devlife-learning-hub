package com.devlife.persistence;

import com.devlife.runtime.RuntimeLog;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Migration 2 (Sprint 22): every piece of learning data gets an owner.
//
// A database from Sprint 21 and earlier holds one learner dataset for the whole
// platform. This gives each row a user_id, assigns every existing row to the
// bootstrap administrator (the person the data was always for), puts user_id first in
// every key (so two users can own the same concept), adds the foreign keys to users
// and the indexes for "everything of this user", gives every session a device its own
// user owns, and checks at the end that not one row was lost.
//
// It never deletes a row and never rewrites one's content. Every step looks at the
// database first and does nothing when it is already done, so it is safe to run on a
// new database, on an old one, on a half-migrated one, and again. Back the database up
// first anyway (docs/ownership.md).
//
// MySQL cannot make DDL transactional, so the safety is in the order: columns are
// added as nullable, the data is assigned and verified, and only then do the keys
// change. Stopping anywhere leaves the data in place and the migration resumable.
public final class OwnershipMigration {

    public static final int VERSION = 2;
    // Sync model v3 (Sprint 24): the versioned records, the change feed, the cursors and the device state.
    public static final int SYNC_VERSION = 3;
    // The learning event store (Sprint 26): one new table, created by schema.sql; the migration records that it is there.
    public static final int EVENTS_VERSION = 4;

    // What conflict_records gained in version 3 (column, definition). Added only when missing.
    private static final String[][] CONFLICT_COLUMNS = {
        {"section", "VARCHAR(20) NULL"}, {"record_key", "VARCHAR(190) NULL"}, {"rule", "VARCHAR(30) NULL"},
        {"base_version", "BIGINT NULL"}, {"server_version", "BIGINT NULL"}, {"remote_device_id", "VARCHAR(64) NULL"},
        {"local_value", "JSON NULL"}, {"remote_value", "JSON NULL"}, {"resolved_value", "JSON NULL"},
        {"resolution", "VARCHAR(20) NULL"}, {"resolved_at", "DATETIME(3) NULL"},
    };

    public record TableReport(String table, long before, long after, long assigned) {
    }

    public record Report(boolean alreadyApplied, String ownerId, String ownerName, List<TableReport> tables,
            long devicesRegistered) {

        public boolean rowsPreserved() {
            return tables.stream().allMatch(table -> table.before() == table.after());
        }
    }

    // The primary key (or unique key) of each learner table, without user_id.
    private static final Map<String, List<String>> KEYS = new LinkedHashMap<>();
    // Table -> [old index to drop, new index name, new index columns].
    private static final Map<String, String[]> INDEXES = new LinkedHashMap<>();

    static {
        KEYS.put("progress", List.of("concept_id"));
        KEYS.put("exercise_attempts", List.of("exercise_id"));
        KEYS.put("review_schedule", List.of("concept_id"));
        KEYS.put("mastery", List.of("concept_id"));
        KEYS.put("xp_history", List.of("exercise_id"));
        KEYS.put("notes", List.of("concept_id"));

        INDEXES.put("exercise_attempts", new String[] {"ix_attempts_concept", "ix_attempts_user_concept", "user_id, concept_id"});
        INDEXES.put("xp_history", new String[] {"ix_xp_awarded_at", "ix_xp_user_awarded", "user_id, awarded_at"});
        INDEXES.put("timeline_events", new String[] {"ix_timeline_occurred_at", "ix_timeline_user_occurred", "user_id, occurred_at"});
        INDEXES.put("review_history", new String[] {"ix_review_history_concept", "ix_review_history_user_concept", "user_id, concept_id, reviewed_at"});
    }

    private OwnershipMigration() {
    }

    public static Report apply(Connection db) throws SQLException, StorageException {
        String[] owner = bootstrapAdministrator(db);
        Map<String, Long> before = counts(db);
        Map<String, Long> assigned = new LinkedHashMap<>();
        boolean wasApplied = isRecorded(db);

        for (String table : MySqlStorageProvider.TABLES) {
            assigned.put(table, addAndAssignOwner(db, table, owner == null ? null : owner[0]));
        }

        // review_history points at review_schedule: the old, single-column link goes
        // before the schedule's key changes, the composite one comes back after.
        dropOldScheduleLink(db);

        for (Map.Entry<String, List<String>> key : KEYS.entrySet()) {
            reshapePrimaryKey(db, key.getKey(), key.getValue());
        }

        reshapeTimeline(db);

        for (Map.Entry<String, String[]> index : INDEXES.entrySet()) {
            replaceIndex(db, index.getKey(), index.getValue()[0], index.getValue()[1], index.getValue()[2]);
        }

        for (String table : MySqlStorageProvider.TABLES) {
            addForeignKey(db, table, "fk_" + shortName(table) + "_user", "FOREIGN KEY (user_id) REFERENCES users (id)");
        }

        addForeignKey(db, "review_history", "fk_review_history_schedule", "FOREIGN KEY (user_id, concept_id) "
                + "REFERENCES review_schedule (user_id, concept_id) ON DELETE CASCADE");

        long devices = registerDevicesOfExistingSessions(db);

        Map<String, Long> after = counts(db);
        List<TableReport> tables = new ArrayList<>();

        for (String table : MySqlStorageProvider.TABLES) {
            tables.add(new TableReport(table, before.get(table), after.get(table), assigned.get(table)));
        }

        Report report = new Report(wasApplied, owner == null ? null : owner[0], owner == null ? null : owner[1],
                tables, devices);

        if (!report.rowsPreserved()) {
            throw new StorageException(StorageErrorCode.INTERNAL,
                    "A migração de propriedade alterou o número de linhas de uma tabela; verifique o relatório e restaure o backup.");
        }

        applySyncModel(db);
        ensureModeratorRoleAllowed(db);

        record(db, 1, "baseline (Sprint 21)");
        record(db, VERSION, "ownership (Sprint 22)");
        record(db, SYNC_VERSION, "sync model v3 (Sprint 24)");
        record(db, EVENTS_VERSION, "learning event store (Sprint 26)");
        RuntimeLog.info("migration", "propriedade aplicada: " + tables.stream()
                .map(table -> table.table() + "=" + table.after() + "(+" + table.assigned() + " atribuídas)")
                .reduce((a, b) -> a + " " + b).orElse(""));

        return report;
    }

    // Whether the ownership migration is recorded as done.
    public static boolean isRecorded(Connection db) throws SQLException {
        return isRecorded(db, VERSION);
    }

    public static boolean isRecorded(Connection db, int version) throws SQLException {
        if (!tableExists(db, "schema_migrations")) {
            return false;
        }

        try (PreparedStatement q = db.prepareStatement("SELECT COUNT(*) FROM schema_migrations WHERE version = ?")) {
            q.setInt(1, version);

            try (ResultSet rows = q.executeQuery()) {
                rows.next();
                return rows.getLong(1) > 0;
            }
        }
    }

    // Steps ----------------------------------------------------------------------------------

    // Version 3 only adds: the new tables come from schema.sql, and here conflict_records gets the columns
    // that describe a conflict. Nothing is changed or deleted, and a column that is already there is left alone.
    private static void applySyncModel(Connection db) throws SQLException {
        for (String[] column : CONFLICT_COLUMNS) {
            if (!columnExists(db, "conflict_records", column[0])) {
                update(db, "ALTER TABLE conflict_records ADD COLUMN " + column[0] + " " + column[1]);
            }
        }

        if (!indexExists(db, "conflict_records", "ix_conflicts_record")) {
            update(db, "ALTER TABLE conflict_records ADD KEY ix_conflicts_record (user_id, section, record_key)");
        }
    }

    private static String[] bootstrapAdministrator(Connection db) throws SQLException {
        try (Statement s = db.createStatement(); ResultSet rows = s.executeQuery(
                "SELECT id, first_name, last_name FROM users WHERE bootstrap_slot = 1")) {
            return rows.next() ? new String[] {rows.getString(1), rows.getString(2) + " " + rows.getString(3)} : null;
        }
    }

    private static long addAndAssignOwner(Connection db, String table, String ownerId) throws SQLException, StorageException {
        if (!columnExists(db, table, "user_id")) {
            update(db, "ALTER TABLE " + table + " ADD COLUMN user_id CHAR(36) NULL FIRST");
        }

        long assigned = 0;

        if (ownerId != null) {
            try (PreparedStatement q = db.prepareStatement("UPDATE " + table + " SET user_id = ? WHERE user_id IS NULL")) {
                q.setString(1, ownerId);
                assigned = q.executeUpdate();
            }
        }

        if (scalar(db, "SELECT COUNT(*) FROM " + table + " WHERE user_id IS NULL") > 0) {
            throw new StorageException(StorageErrorCode.MISSING_SCHEMA,
                    "Há dados de aprendizado em '" + table + "' e ainda não existe o administrador inicial para ser o dono deles. "
                            + "Nada foi perdido nem alterado. Crie o administrador inicial na tela de login e rode a migração de novo.");
        }

        if (columnNullable(db, table, "user_id")) {
            update(db, "ALTER TABLE " + table + " MODIFY COLUMN user_id CHAR(36) NOT NULL");
        }

        return assigned;
    }

    private static void dropOldScheduleLink(Connection db) throws SQLException {
        if (foreignKeyColumns(db, "review_history", "fk_review_history_schedule") == 1) {
            update(db, "ALTER TABLE review_history DROP FOREIGN KEY fk_review_history_schedule");
        }
    }

    private static void reshapePrimaryKey(Connection db, String table, List<String> columns) throws SQLException {
        List<String> wanted = new ArrayList<>(List.of("user_id"));

        wanted.addAll(columns);

        if (!keyColumns(db, table, "PRIMARY").equals(wanted)) {
            update(db, "ALTER TABLE " + table + " DROP PRIMARY KEY, ADD PRIMARY KEY (" + String.join(", ", wanted) + ")");
        }
    }

    private static void reshapeTimeline(Connection db) throws SQLException {
        if (indexExists(db, "timeline_events", "uq_timeline_concept_event")) {
            update(db, "ALTER TABLE timeline_events DROP INDEX uq_timeline_concept_event");
        }

        if (!indexExists(db, "timeline_events", "uq_timeline_user_concept_event")) {
            update(db, "ALTER TABLE timeline_events ADD UNIQUE KEY uq_timeline_user_concept_event (user_id, concept_id, event_type)");
        }
    }

    // The new index first, so the old one is never the only thing a foreign key can use.
    private static void replaceIndex(Connection db, String table, String old, String name, String columns) throws SQLException {
        if (!indexExists(db, table, name)) {
            update(db, "ALTER TABLE " + table + " ADD KEY " + name + " (" + columns + ")");
        }

        if (indexExists(db, table, old)) {
            update(db, "ALTER TABLE " + table + " DROP INDEX " + old);
        }
    }

    private static void addForeignKey(Connection db, String table, String name, String definition) throws SQLException {
        if (!foreignKeyExists(db, table, name)) {
            update(db, "ALTER TABLE " + table + " ADD CONSTRAINT " + name + " " + definition);
        }
    }

    private static String shortName(String table) {
        return switch (table) {
            case "timeline_events" -> "timeline";
            case "exercise_attempts" -> "attempts";
            case "review_schedule" -> "schedule";
            case "review_history" -> "review_history";
            case "xp_history" -> "xp";
            default -> table;
        };
    }

    private static void ensureModeratorRoleAllowed(Connection db) throws SQLException {
        if (!tableExists(db, "users")) {
            return;
        }
        try (Statement s = db.createStatement()) {
            s.execute("ALTER TABLE users DROP CHECK chk_users_role");
        } catch (SQLException ignored) {
            // Check constraint may not exist or may have already been dropped
        }
        try (Statement s = db.createStatement()) {
            s.execute("ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('ADMIN', 'MANAGER', 'MODERATOR', 'STUDENT'))");
        } catch (SQLException ignored) {
            // Constraint may already be present or check constraints unsupported
        }
    }

    // Every browser that already signed in becomes its user's device, then each session is
    // bound to it. A session of a user is never bound to a device of another.
    private static long registerDevicesOfExistingSessions(Connection db) throws SQLException {
        if (!tableExists(db, "devices")) {
            return 0;
        }

        long registered;

        try (Statement s = db.createStatement()) {
            registered = s.executeUpdate("INSERT IGNORE INTO devices "
                    + "(owner_user_id, id, name, user_agent, first_seen_at, last_seen_at) "
                    + "SELECT user_id, device_id, '', MAX(user_agent), MIN(created_at), MAX(last_seen_at) "
                    + "FROM auth_sessions WHERE device_id IS NOT NULL GROUP BY user_id, device_id");
        }

        if (!indexExists(db, "auth_sessions", "ix_sessions_owner_device")) {
            update(db, "ALTER TABLE auth_sessions ADD KEY ix_sessions_owner_device (user_id, device_id)");
        }

        addForeignKey(db, "auth_sessions", "fk_sessions_device",
                "FOREIGN KEY (user_id, device_id) REFERENCES devices (owner_user_id, id)");
        return registered;
    }

    private static void record(Connection db, int version, String name) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "INSERT IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)")) {
            q.setInt(1, version);
            q.setString(2, name);
            q.setObject(3, LocalDateTime.now(ZoneOffset.UTC));
            q.executeUpdate();
        }
    }

    // Looking ------------------------------------------------------------------------------------

    private static Map<String, Long> counts(Connection db) throws SQLException {
        Map<String, Long> counts = new LinkedHashMap<>();

        for (String table : MySqlStorageProvider.TABLES) {
            counts.put(table, tableExists(db, table) ? scalar(db, "SELECT COUNT(*) FROM " + table) : 0L);
        }

        return counts;
    }

    private static long scalar(Connection db, String sql) throws SQLException {
        try (Statement s = db.createStatement(); ResultSet rows = s.executeQuery(sql)) {
            rows.next();
            return rows.getLong(1);
        }
    }

    private static void update(Connection db, String sql) throws SQLException {
        try (Statement s = db.createStatement()) {
            s.executeUpdate(sql);
        }
    }

    private static boolean tableExists(Connection db, String table) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?", table) > 0;
    }

    private static boolean columnExists(Connection db, String table, String column) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() "
                + "AND table_name = ? AND column_name = ?", table, column) > 0;
    }

    private static boolean columnNullable(Connection db, String table, String column) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() "
                + "AND table_name = ? AND column_name = ? AND is_nullable = 'YES'", table, column) > 0;
    }

    private static boolean indexExists(Connection db, String table, String index) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() "
                + "AND table_name = ? AND index_name = ?", table, index) > 0;
    }

    private static boolean foreignKeyExists(Connection db, String table, String name) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = DATABASE() "
                + "AND table_name = ? AND constraint_name = ? AND constraint_type = 'FOREIGN KEY'", table, name) > 0;
    }

    private static long foreignKeyColumns(Connection db, String table, String name) throws SQLException {
        return query(db, "SELECT COUNT(*) FROM information_schema.key_column_usage WHERE table_schema = DATABASE() "
                + "AND table_name = ? AND constraint_name = ?", table, name);
    }

    private static List<String> keyColumns(Connection db, String table, String index) throws SQLException {
        try (PreparedStatement q = db.prepareStatement("SELECT column_name FROM information_schema.statistics "
                + "WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? ORDER BY seq_in_index")) {
            q.setString(1, table);
            q.setString(2, index);

            try (ResultSet rows = q.executeQuery()) {
                List<String> columns = new ArrayList<>();

                while (rows.next()) {
                    columns.add(rows.getString(1).toLowerCase());
                }

                return columns;
            }
        }
    }

    private static long query(Connection db, String sql, String... values) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) {
                q.setString(i + 1, values[i]);
            }

            try (ResultSet rows = q.executeQuery()) {
                rows.next();
                return rows.getLong(1);
            }
        }
    }
}
