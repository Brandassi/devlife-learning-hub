package com.devlife.governance;

import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.SqlErrors;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.devlife.runtime.RuntimeLog;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

// What a learner did in the API governance exercises and in the War Room Lab, in MySQL, so leadership can read it from
// any device. The browser keeps its own copy (offline first) and sends it here after each action.
//
//   * Always the learner's own rows: the user is the one the session proves, the request never names who writes.
//   * Idempotent. A sync carries the records the device holds; a record that is already there is changed only if the
//     incoming one is not older (so a device that was offline cannot overwrite a newer decision), and sending the
//     same batch twice changes nothing. "remove" deletes records by id (clearing the history from a device) and leaves a
//     tombstone, so another device that still holds an older copy cannot send it back as a new record.
//   * Atomic. One sync is one transaction, answered with the learner's records as they are afterwards, so the device
//     can converge on what the server holds.
//   * Checked. Every field is validated; a batch with an invalid record is refused as a whole.
public final class GovernanceStore {

    public static final int MAX_ITEMS = 100;
    public static final int MAX_NOTES = 10;
    public static final int MAX_NOTE_LENGTH = 500;
    public static final int MAX_ATTEMPTS = 1000;
    private static final Duration MAX_FUTURE = Duration.ofMinutes(10);
    private static final Pattern IDENTIFIER = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$");
    private static final Set<String> DECISION_STATUSES = Set.of("APPROVED", "CHANGES_REQUESTED");
    private static final int MYSQL_DEADLOCK = 1213;
    private static final int MYSQL_DUPLICATE = 1062;
    private static final int TRANSACTION_TRIES = 3;
    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");

    private final StorageConfig config;
    private final ConnectionPool pool;
    private final ObjectMapper mapper = new ObjectMapper();

    public GovernanceStore(StorageConfig config, ConnectionPool pool) {
        this.config = config;
        this.pool = pool;
        ensureSchema();
    }

    // The same tables as db/schema.sql: a database that was installed before they existed gets them when the bridge
    // starts, without anybody having to run the migration by hand. A failure is logged, never silent.
    private void ensureSchema() {
        List<String> statements = List.of(
                "CREATE TABLE IF NOT EXISTS user_governance_decisions ("
                        + " id BIGINT NOT NULL AUTO_INCREMENT, user_id CHAR(36) NOT NULL, request_id VARCHAR(64) NOT NULL,"
                        + " status VARCHAR(24) NOT NULL, attempts INT NOT NULL DEFAULT 1, auditor_notes TEXT NULL,"
                        + " decided_at DATETIME(3) NOT NULL, PRIMARY KEY (id),"
                        + " UNIQUE KEY uq_ugd_user_request (user_id, request_id),"
                        + " CONSTRAINT fk_ugd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB",
                "CREATE TABLE IF NOT EXISTS user_incident_resolutions ("
                        + " id BIGINT NOT NULL AUTO_INCREMENT, user_id CHAR(36) NOT NULL, incident_id VARCHAR(64) NOT NULL,"
                        + " selected_option VARCHAR(64) NOT NULL, is_correct TINYINT(1) NOT NULL,"
                        + " attempts INT NOT NULL DEFAULT 1, resolved_at DATETIME(3) NOT NULL, PRIMARY KEY (id),"
                        + " UNIQUE KEY uq_uir_user_incident (user_id, incident_id),"
                        + " CONSTRAINT fk_uir_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB",
                "CREATE TABLE IF NOT EXISTS user_openapi_audits ("
                        + " id BIGINT NOT NULL AUTO_INCREMENT, user_id CHAR(36) NOT NULL, contract_id VARCHAR(64) NOT NULL,"
                        + " attempts INT NOT NULL DEFAULT 1, audited_at DATETIME(3) NOT NULL, PRIMARY KEY (id),"
                        + " UNIQUE KEY uq_uoa_user_contract (user_id, contract_id),"
                        + " CONSTRAINT fk_uoa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB",
                "CREATE TABLE IF NOT EXISTS user_engineering_activities ("
                        + " id BIGINT NOT NULL AUTO_INCREMENT, user_id CHAR(36) NOT NULL, activity_id VARCHAR(64) NOT NULL,"
                        + " recorded TINYINT(1) NOT NULL, observed_at DATETIME(3) NOT NULL, PRIMARY KEY (id),"
                        + " UNIQUE KEY uq_uea_user_activity (user_id, activity_id),"
                        + " CONSTRAINT fk_uea_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB",
                "CREATE TABLE IF NOT EXISTS user_incident_streaks ("
                        + " user_id CHAR(36) NOT NULL, current_streak INT NOT NULL DEFAULT 0, last_date_utc VARCHAR(10) NOT NULL,"
                        + " updated_at DATETIME(3) NOT NULL, PRIMARY KEY (user_id),"
                        + " CONSTRAINT fk_uis_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB",
                "CREATE TABLE IF NOT EXISTS user_governance_tombstones ("
                        + " id BIGINT NOT NULL AUTO_INCREMENT, user_id CHAR(36) NOT NULL, channel VARCHAR(16) NOT NULL,"
                        + " record_id VARCHAR(64) NOT NULL, removed_at DATETIME(3) NOT NULL, PRIMARY KEY (id),"
                        + " UNIQUE KEY uq_ugt_user_record (user_id, channel, record_id),"
                        + " CONSTRAINT fk_ugt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                        + ") ENGINE = InnoDB");

        try (Connection db = pool.get(); Statement statement = db.createStatement()) {
            for (String sql : statements) {
                statement.execute(sql);
            }
        } catch (SQLException | StorageException e) {
            RuntimeLog.error("governance-schema", "não foi possível garantir as tabelas de governança: " + e.getMessage());
        }
    }

    // Plumbing ------------------------------------------------------------------------------------------------

    private interface Work<T> {
        T run(Connection db) throws SQLException, StorageException;
    }

    private static final class Retry extends RuntimeException {
        private final SQLException failure;

        Retry(SQLException failure) {
            super(failure);
            this.failure = failure;
        }
    }

    private <T> T transaction(Work<T> work) throws StorageException {
        for (int attempt = 1;; attempt += 1) {
            try {
                return once(work);
            } catch (Retry e) {
                if (attempt >= TRANSACTION_TRIES) {
                    throw SqlErrors.translate(e.failure, config);
                }

                RuntimeLog.warn("governance-retry", "transação de governança repetida (tentativa " + (attempt + 1) + "): "
                        + e.failure.getErrorCode());
            }
        }
    }

    private <T> T once(Work<T> work) throws StorageException {
        try (Connection db = pool.get()) {
            db.setAutoCommit(false);
            db.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);

            try {
                T result = work.run(db);

                db.commit();
                return result;
            } catch (SQLException | StorageException | RuntimeException e) {
                try {
                    db.rollback();
                } catch (SQLException ignored) {
                    // The original failure is the one worth reporting.
                }

                if (e instanceof SQLException sql) {
                    // Two devices syncing the same record at once: the second one finds the first one's row.
                    if (sql.getErrorCode() == MYSQL_DEADLOCK || sql.getErrorCode() == MYSQL_DUPLICATE) {
                        throw new Retry(sql);
                    }

                    throw SqlErrors.translate(sql, config);
                }

                if (e instanceof StorageException storage) {
                    throw storage;
                }

                throw (RuntimeException) e;
            }
        } catch (SQLException e) {
            throw SqlErrors.translate(e, config);
        }
    }

    private static StorageException invalid(String message) {
        return new StorageException(StorageErrorCode.INVALID_DATA, message);
    }

    private static String iso(LocalDateTime moment) {
        return ISO.format(moment);
    }

    // Reading what arrives ----------------------------------------------------------------------------------

    private static String identifier(JsonNode item, String field) throws StorageException {
        JsonNode value = item.path(field);

        if (!value.isTextual() || !IDENTIFIER.matcher(value.asText()).matches()) {
            throw invalid(field + " must be 1 to 64 characters: letters, digits and . _ -");
        }

        return value.asText();
    }

    private static int attempts(JsonNode item) throws StorageException {
        JsonNode value = item.path("attempts");

        if (value.isMissingNode() || value.isNull()) {
            return 1;
        }

        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 1 || value.asInt() > MAX_ATTEMPTS) {
            throw invalid("attempts must be a whole number from 1 to " + MAX_ATTEMPTS);
        }

        return value.asInt();
    }

    private static LocalDateTime moment(JsonNode item, String field) throws StorageException {
        JsonNode value = item.path(field);

        if (!value.isTextual()) {
            throw invalid(field + " must be an ISO 8601 moment");
        }

        Instant at;

        try {
            at = Instant.parse(value.asText());
        } catch (DateTimeParseException first) {
            try {
                at = OffsetDateTime.parse(value.asText()).toInstant();
            } catch (DateTimeParseException second) {
                throw invalid(field + " is not a valid ISO 8601 moment: " + value.asText());
            }
        }

        if (at.isAfter(Instant.now().plus(MAX_FUTURE))) {
            throw invalid(field + " is in the future");
        }

        // DATETIME(3): milliseconds are what the column keeps, so that is what is compared.
        return LocalDateTime.ofInstant(at.truncatedTo(java.time.temporal.ChronoUnit.MILLIS), ZoneOffset.UTC);
    }

    private static JsonNode list(JsonNode body, String field) throws StorageException {
        if (body == null || !body.isObject()) {
            throw invalid("send an object with {\"" + field + "\": [...], \"remove\": [...]}");
        }

        JsonNode items = body.path(field);

        if (!items.isMissingNode() && !items.isNull() && !items.isArray()) {
            throw invalid(field + " must be a list");
        }

        if (items.size() > MAX_ITEMS) {
            throw invalid("at most " + MAX_ITEMS + " records per sync");
        }

        return items;
    }

    // A record cleared on purpose, and when (the device's clock; the server's own when the device does not say).
    private record Removal(String id, LocalDateTime at) {
    }

    // "remove": [id, ...] or [{id, removedAt}, ...].
    private static List<Removal> removals(JsonNode body) throws StorageException {
        JsonNode remove = body.path("remove");

        if (remove.isMissingNode() || remove.isNull()) {
            return List.of();
        }

        if (!remove.isArray() || remove.size() > MAX_ITEMS) {
            throw invalid("remove must be a list of at most " + MAX_ITEMS + " ids");
        }

        List<Removal> removals = new ArrayList<>();

        for (JsonNode entry : remove) {
            if (entry.isTextual() && IDENTIFIER.matcher(entry.asText()).matches()) {
                removals.add(new Removal(entry.asText(), null));
            } else if (entry.isObject()) {
                LocalDateTime at = entry.path("removedAt").isMissingNode() || entry.path("removedAt").isNull()
                        ? null
                        : moment(entry, "removedAt");

                removals.add(new Removal(identifier(entry, "id"), at));
            } else {
                throw invalid("remove must hold ids of 1 to 64 characters: letters, digits and . _ -");
            }
        }

        return removals;
    }

    private static void rejectDuplicates(List<String> keys) throws StorageException {
        Set<String> seen = new HashSet<>();

        for (String key : keys) {
            if (!seen.add(key)) {
                throw invalid("the same record is sent twice: " + key);
            }
        }
    }

    // Writing: one generic step per table --------------------------------------------------------------------

    // A record to store: the key, the moment that decides which copy is newer, and the other columns in order.
    private record Row(String key, LocalDateTime at, Object[] values) {
    }

    // Which table a sync writes and how its columns are named.
    private record Table(String channel, String name, String keyColumn, String momentColumn, List<String> valueColumns) {
    }

    private static final Table DECISIONS = new Table("inbox", "user_governance_decisions", "request_id", "decided_at",
            List.of("status", "attempts", "auditor_notes"));
    private static final Table INCIDENTS = new Table("incidents", "user_incident_resolutions", "incident_id", "resolved_at",
            List.of("selected_option", "is_correct", "attempts"));
    private static final Table AUDITS = new Table("audits", "user_openapi_audits", "contract_id", "audited_at", List.of("attempts"));
    private static final Table ACTIVITIES = new Table("activities", "user_engineering_activities", "activity_id", "observed_at", List.of("recorded"));

    private void apply(Connection db, Table table, String userId, List<Removal> removed, List<Row> rows) throws SQLException {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);

        for (Removal removal : removed) {
            LocalDateTime at = removal.at() == null ? now : removal.at();

            // Only the copies that existed when it was cleared go: a record saved after that is a new one.
            try (PreparedStatement delete = db.prepareStatement("DELETE FROM " + table.name() + " WHERE user_id = ? AND "
                    + table.keyColumn() + " = ? AND " + table.momentColumn() + " <= ?")) {
                delete.setString(1, userId);
                delete.setString(2, removal.id());
                delete.setObject(3, at);
                delete.executeUpdate();
            }

            try (PreparedStatement tombstone = db.prepareStatement("INSERT INTO user_governance_tombstones"
                    + " (user_id, channel, record_id, removed_at) VALUES (?, ?, ?, ?) AS incoming"
                    + " ON DUPLICATE KEY UPDATE removed_at = GREATEST(user_governance_tombstones.removed_at, incoming.removed_at)")) {
                tombstone.setString(1, userId);
                tombstone.setString(2, table.channel());
                tombstone.setString(3, removal.id());
                tombstone.setObject(4, at);
                tombstone.executeUpdate();
            }
        }

        int width = table.valueColumns().size();

        for (Row row : rows) {
            LocalDateTime cleared = null;

            try (PreparedStatement select = db.prepareStatement("SELECT removed_at FROM user_governance_tombstones"
                    + " WHERE user_id = ? AND channel = ? AND record_id = ?")) {
                select.setString(1, userId);
                select.setString(2, table.channel());
                select.setString(3, row.key());

                try (ResultSet found = select.executeQuery()) {
                    if (found.next()) {
                        cleared = found.getObject(1, LocalDateTime.class);
                    }
                }
            }

            // An older copy of something that was cleared is not sent back to life: the device learns it from the answer.
            if (cleared != null && !row.at().isAfter(cleared)) {
                continue;
            }

            LocalDateTime existing = null;

            try (PreparedStatement select = db.prepareStatement("SELECT " + table.momentColumn() + " FROM " + table.name()
                    + " WHERE user_id = ? AND " + table.keyColumn() + " = ? FOR UPDATE")) {
                select.setString(1, userId);
                select.setString(2, row.key());

                try (ResultSet found = select.executeQuery()) {
                    if (found.next()) {
                        existing = found.getObject(1, LocalDateTime.class);
                    }
                }
            }

            if (existing == null) {
                try (PreparedStatement insert = db.prepareStatement("INSERT INTO " + table.name() + " (user_id, "
                        + table.keyColumn() + ", " + String.join(", ", table.valueColumns()) + ", " + table.momentColumn()
                        + ") VALUES (?, ?" + ", ?".repeat(width + 1) + ")")) {
                    insert.setString(1, userId);
                    insert.setString(2, row.key());
                    bind(insert, 3, row.values());
                    insert.setObject(3 + width, row.at());
                    insert.executeUpdate();
                }
            } else if (!row.at().isBefore(existing)) {
                String assignments = String.join(" = ?, ", table.valueColumns()) + " = ?, " + table.momentColumn() + " = ?";

                try (PreparedStatement update = db.prepareStatement("UPDATE " + table.name() + " SET " + assignments
                        + " WHERE user_id = ? AND " + table.keyColumn() + " = ?")) {
                    bind(update, 1, row.values());
                    update.setObject(1 + width, row.at());
                    update.setString(2 + width, userId);
                    update.setString(3 + width, row.key());
                    update.executeUpdate();
                }
            }
        }
    }

    private static void bind(PreparedStatement statement, int first, Object[] values) throws SQLException {
        for (int i = 0; i < values.length; i += 1) {
            statement.setObject(first + i, values[i]);
        }
    }

    // Governance decisions (the homologation inbox) ----------------------------------------------------------------

    public ObjectNode syncDecisions(String userId, JsonNode body) throws StorageException {
        JsonNode items = list(body, "decisions");
        List<Removal> removed = removals(body);
        List<Row> rows = new ArrayList<>();

        for (JsonNode item : items) {
            if (!item.isObject()) {
                throw invalid("a decision must be an object");
            }

            String status = item.path("status").asText("");

            if (!DECISION_STATUSES.contains(status)) {
                throw invalid("status must be APPROVED or CHANGES_REQUESTED");
            }

            JsonNode notes = item.path("auditorNotes");

            if (!notes.isMissingNode() && !notes.isNull() && !notes.isArray()) {
                throw invalid("auditorNotes must be a list of texts");
            }

            if (notes.size() > MAX_NOTES) {
                throw invalid("at most " + MAX_NOTES + " auditorNotes");
            }

            ArrayNode cleaned = JSON.arrayNode();

            for (JsonNode note : notes) {
                if (!note.isTextual() || note.asText().length() > MAX_NOTE_LENGTH) {
                    throw invalid("each auditor note must be a text of at most " + MAX_NOTE_LENGTH + " characters");
                }

                cleaned.add(note.asText());
            }

            String serialized;

            try {
                serialized = mapper.writeValueAsString(cleaned);
            } catch (JsonProcessingException e) {
                throw invalid("auditorNotes could not be read");
            }

            rows.add(new Row(identifier(item, "requestId"), moment(item, "decidedAt"),
                    new Object[] { status, attempts(item), serialized }));
        }

        rejectDuplicates(rows.stream().map(Row::key).toList());

        return transaction(db -> {
            apply(db, DECISIONS, userId, removed, rows);
            return decisionsOf(db, userId);
        });
    }

    public ObjectNode decisions(String userId) throws StorageException {
        return transaction(db -> decisionsOf(db, userId));
    }

    private ObjectNode decisionsOf(Connection db, String userId) throws SQLException {
        ObjectNode result = JSON.objectNode();
        ArrayNode decisions = result.put("userId", userId).putArray("decisions");

        try (PreparedStatement select = db.prepareStatement("SELECT request_id, status, attempts, auditor_notes, decided_at"
                + " FROM user_governance_decisions WHERE user_id = ? ORDER BY decided_at, id")) {
            select.setString(1, userId);

            try (ResultSet rows = select.executeQuery()) {
                while (rows.next()) {
                    ObjectNode item = decisions.addObject();

                    item.put("requestId", rows.getString("request_id"));
                    item.put("status", rows.getString("status"));
                    item.put("attempts", rows.getInt("attempts"));
                    item.set("auditorNotes", notesOf(rows.getString("auditor_notes")));
                    item.put("decidedAt", iso(rows.getObject("decided_at", LocalDateTime.class)));
                }
            }
        }

        result.set("removed", tombstonesOf(db, userId, DECISIONS));
        return result;
    }

    // What was cleared on purpose, so a device can drop its own older copy.
    private ArrayNode tombstonesOf(Connection db, String userId, Table table) throws SQLException {
        ArrayNode removed = JSON.arrayNode();

        try (PreparedStatement select = db.prepareStatement("SELECT record_id, removed_at FROM user_governance_tombstones"
                + " WHERE user_id = ? AND channel = ? ORDER BY removed_at, id")) {
            select.setString(1, userId);
            select.setString(2, table.channel());

            try (ResultSet rows = select.executeQuery()) {
                while (rows.next()) {
                    ObjectNode item = removed.addObject();

                    item.put("id", rows.getString("record_id"));
                    item.put("removedAt", iso(rows.getObject("removed_at", LocalDateTime.class)));
                }
            }
        }

        return removed;
    }

    private JsonNode notesOf(String stored) {
        if (stored == null || stored.isBlank()) {
            return JSON.arrayNode();
        }

        try {
            JsonNode parsed = mapper.readTree(stored);

            return parsed.isArray() ? parsed : JSON.arrayNode();
        } catch (JsonProcessingException e) {
            RuntimeLog.warn("governance-notes", "notas do auditor ilegíveis; devolvendo lista vazia");
            return JSON.arrayNode();
        }
    }

    // Incident resolutions (War Room Lab) --------------------------------------------------------------------------

    public ObjectNode syncIncidents(String userId, JsonNode body) throws StorageException {
        JsonNode items = list(body, "resolutions");
        List<Removal> removed = removals(body);
        List<Row> rows = new ArrayList<>();

        for (JsonNode item : items) {
            if (!item.isObject()) {
                throw invalid("a resolution must be an object");
            }

            if (!item.path("isCorrect").isBoolean()) {
                throw invalid("isCorrect must be true or false");
            }

            rows.add(new Row(identifier(item, "incidentId"), moment(item, "resolvedAt"),
                    new Object[] { identifier(item, "selectedOption"), item.path("isCorrect").asBoolean() ? 1 : 0, attempts(item) }));
        }

        rejectDuplicates(rows.stream().map(Row::key).toList());

        Streak streak = streak(body);

        return transaction(db -> {
            apply(db, INCIDENTS, userId, removed, rows);

            if (streak != null) {
                applyStreak(db, userId, streak);
            }

            return incidentsOf(db, userId);
        });
    }

    public ObjectNode incidents(String userId) throws StorageException {
        return transaction(db -> incidentsOf(db, userId));
    }

    private ObjectNode incidentsOf(Connection db, String userId) throws SQLException {
        ObjectNode result = JSON.objectNode();
        ArrayNode resolutions = result.put("userId", userId).putArray("resolutions");

        try (PreparedStatement select = db.prepareStatement("SELECT incident_id, selected_option, is_correct, attempts, resolved_at"
                + " FROM user_incident_resolutions WHERE user_id = ? ORDER BY resolved_at, id")) {
            select.setString(1, userId);

            try (ResultSet rows = select.executeQuery()) {
                while (rows.next()) {
                    ObjectNode item = resolutions.addObject();

                    item.put("incidentId", rows.getString("incident_id"));
                    item.put("selectedOption", rows.getString("selected_option"));
                    item.put("isCorrect", rows.getBoolean("is_correct"));
                    item.put("attempts", rows.getInt("attempts"));
                    item.put("resolvedAt", iso(rows.getObject("resolved_at", LocalDateTime.class)));
                }
            }
        }

        result.set("removed", tombstonesOf(db, userId, INCIDENTS));
        result.set("streak", streakOf(db, userId));
        return result;
    }

    // The daily streak ------------------------------------------------------------------------------------------
    //
    // The run of consecutive UTC days that ends at lastDate. It travels with the incident sync. Two runs that overlap or
    // touch (one ends the day before the other starts) are the same run seen by two devices: they are joined, so a device
    // that knows only some of the days can never shorten what another device already reported. Runs that are apart are
    // different runs: the later one is the streak. Whether the run is still alive is the reader's decision.

    public static final int MAX_STREAK = 3660;
    private static final LocalDate FIRST_STREAK_DATE = LocalDate.of(2020, 1, 1);

    private record Streak(int current, LocalDate lastDate) {
    }

    private static Streak streak(JsonNode body) throws StorageException {
        JsonNode value = body.path("streak");

        if (value.isMissingNode() || value.isNull()) {
            return null;
        }

        if (!value.isObject()) {
            throw invalid("streak must be an object {currentStreak, lastDateUtc}");
        }

        JsonNode current = value.path("currentStreak");

        if (!current.isIntegralNumber() || !current.canConvertToInt() || current.asInt() < 1 || current.asInt() > MAX_STREAK) {
            throw invalid("currentStreak must be a whole number from 1 to " + MAX_STREAK);
        }

        LocalDate last;

        try {
            last = value.path("lastDateUtc").isTextual() && value.path("lastDateUtc").asText().length() == 10
                    ? LocalDate.parse(value.path("lastDateUtc").asText())
                    : null;
        } catch (DateTimeParseException e) {
            last = null;
        }

        if (last == null) {
            throw invalid("lastDateUtc must be a UTC date as YYYY-MM-DD");
        }

        // A day of slack for clocks that run ahead; the run cannot be longer than the days since the first one.
        if (last.isAfter(LocalDate.now(ZoneOffset.UTC).plusDays(1)) || last.isBefore(FIRST_STREAK_DATE)) {
            throw invalid("lastDateUtc is not a plausible date");
        }

        return new Streak(current.asInt(), last);
    }

    private void applyStreak(Connection db, String userId, Streak streak) throws SQLException {
        Integer existingStreak = null;
        LocalDate existingDate = null;

        try (PreparedStatement select = db.prepareStatement(
                "SELECT current_streak, last_date_utc FROM user_incident_streaks WHERE user_id = ? FOR UPDATE")) {
            select.setString(1, userId);

            try (ResultSet found = select.executeQuery()) {
                if (found.next()) {
                    existingStreak = found.getInt(1);
                    existingDate = LocalDate.parse(found.getString(2));
                }
            }
        }

        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);

        if (existingDate == null) {
            try (PreparedStatement insert = db.prepareStatement("INSERT INTO user_incident_streaks"
                    + " (user_id, current_streak, last_date_utc, updated_at) VALUES (?, ?, ?, ?)")) {
                insert.setString(1, userId);
                insert.setInt(2, streak.current());
                insert.setString(3, streak.lastDate().toString());
                insert.setObject(4, now);
                insert.executeUpdate();
            }

            return;
        }

        Streak joined = join(new Streak(existingStreak, existingDate), streak);

        if (joined.current() != existingStreak || !joined.lastDate().equals(existingDate)) {
            try (PreparedStatement update = db.prepareStatement("UPDATE user_incident_streaks"
                    + " SET current_streak = ?, last_date_utc = ?, updated_at = ? WHERE user_id = ?")) {
                update.setInt(1, joined.current());
                update.setString(2, joined.lastDate().toString());
                update.setObject(3, now);
                update.setString(4, userId);
                update.executeUpdate();
            }
        }
    }

    // The streak after seeing a second run: the union when they overlap or touch, otherwise the one that ends later.
    private static Streak join(Streak stored, Streak incoming) {
        LocalDate storedStart = stored.lastDate().minusDays(stored.current() - 1L);
        LocalDate incomingStart = incoming.lastDate().minusDays(incoming.current() - 1L);
        boolean together = !incomingStart.isAfter(stored.lastDate().plusDays(1)) && !storedStart.isAfter(incoming.lastDate().plusDays(1));

        if (together) {
            LocalDate start = storedStart.isBefore(incomingStart) ? storedStart : incomingStart;
            LocalDate end = stored.lastDate().isAfter(incoming.lastDate()) ? stored.lastDate() : incoming.lastDate();
            long days = java.time.temporal.ChronoUnit.DAYS.between(start, end) + 1;

            return new Streak((int) Math.min(days, MAX_STREAK), end);
        }

        return incoming.lastDate().isAfter(stored.lastDate()) ? incoming : stored;
    }

    private JsonNode streakOf(Connection db, String userId) throws SQLException {
        try (PreparedStatement select = db.prepareStatement(
                "SELECT current_streak, last_date_utc, updated_at FROM user_incident_streaks WHERE user_id = ?")) {
            select.setString(1, userId);

            try (ResultSet found = select.executeQuery()) {
                if (!found.next()) {
                    return JSON.nullNode();
                }

                ObjectNode streak = JSON.objectNode();

                streak.put("currentStreak", found.getInt("current_streak"));
                streak.put("lastDateUtc", found.getString("last_date_utc"));
                streak.put("updatedAt", iso(found.getObject("updated_at", LocalDateTime.class)));
                return streak;
            }
        }
    }

    // OpenAPI audits ---------------------------------------------------------------------------------------------

    public ObjectNode syncAudits(String userId, JsonNode body) throws StorageException {
        JsonNode items = list(body, "audits");
        List<Removal> removed = removals(body);
        List<Row> rows = new ArrayList<>();

        for (JsonNode item : items) {
            if (!item.isObject()) {
                throw invalid("an audit must be an object");
            }

            rows.add(new Row(identifier(item, "contractId"), moment(item, "auditedAt"), new Object[] { attempts(item) }));
        }

        rejectDuplicates(rows.stream().map(Row::key).toList());

        return transaction(db -> {
            apply(db, AUDITS, userId, removed, rows);
            return auditsOf(db, userId);
        });
    }

    public ObjectNode audits(String userId) throws StorageException {
        return transaction(db -> auditsOf(db, userId));
    }

    private ObjectNode auditsOf(Connection db, String userId) throws SQLException {
        ObjectNode result = JSON.objectNode();
        ArrayNode audits = result.put("userId", userId).putArray("audits");

        try (PreparedStatement select = db.prepareStatement("SELECT contract_id, attempts, audited_at"
                + " FROM user_openapi_audits WHERE user_id = ? ORDER BY audited_at, id")) {
            select.setString(1, userId);

            try (ResultSet rows = select.executeQuery()) {
                while (rows.next()) {
                    ObjectNode item = audits.addObject();

                    item.put("contractId", rows.getString("contract_id"));
                    item.put("attempts", rows.getInt("attempts"));
                    item.put("auditedAt", iso(rows.getObject("audited_at", LocalDateTime.class)));
                }
            }
        }

        result.set("removed", tombstonesOf(db, userId, AUDITS));
        return result;
    }

    public ObjectNode syncActivities(String userId, JsonNode body) throws StorageException {
        JsonNode items = list(body, "activities");
        List<Removal> removed = removals(body);
        List<Row> rows = new ArrayList<>();
        for (JsonNode item : items) {
            if (!item.isObject()) throw invalid("an activity must be an object");
            rows.add(new Row(identifier(item, "id"), moment(item, "observedAt"), new Object[] { true }));
        }
        rejectDuplicates(rows.stream().map(Row::key).toList());
        return transaction(db -> {
            apply(db, ACTIVITIES, userId, removed, rows);
            return activitiesOf(db, userId);
        });
    }

    public ObjectNode activities(String userId) throws StorageException {
        return transaction(db -> activitiesOf(db, userId));
    }

    private ObjectNode activitiesOf(Connection db, String userId) throws SQLException {
        ObjectNode result = JSON.objectNode();
        ArrayNode activities = result.put("userId", userId).putArray("activities");
        try (PreparedStatement select = db.prepareStatement("SELECT activity_id, observed_at FROM user_engineering_activities"
                + " WHERE user_id = ? ORDER BY observed_at, id")) {
            select.setString(1, userId);
            try (ResultSet rows = select.executeQuery()) {
                while (rows.next()) {
                    ObjectNode item = activities.addObject();
                    item.put("id", rows.getString("activity_id"));
                    item.put("observedAt", iso(rows.getObject("observed_at", LocalDateTime.class)));
                }
            }
        }
        result.set("removed", tombstonesOf(db, userId, ACTIVITIES));
        return result;
    }
}
