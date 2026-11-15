package com.devlife.persistence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;

// The MySQL storage, over JDBC. Each operation borrows a connection from the
// shared pool (ConnectionPool), which discards the ones a restart of MySQL left
// stale. A save replaces the whole section inside one transaction: it is applied
// completely or not at all.
//
// What is stored is the learner's data only; the generated content is not.
public final class MySqlStorageProvider implements StorageProvider {

    public static final List<String> TABLES = List.of(
            "progress", "timeline_events", "exercise_attempts", "review_schedule",
            "review_history", "mastery", "xp_history", "notes");

    // What the ownership foundation adds (Sprint 22); the storage needs them as much as the data tables.
    public static final List<String> OWNERSHIP_TABLES = List.of("devices", "sync_events", "conflict_records",
            "sync_cursors", "sync_records", "sync_changes", "sync_ops", "device_sync_state", "learning_events");

    private static final int BACKUP_VERSION = 1;
    private static final int MAX_ID_LENGTH = 190;
    private static final Set<String> PROGRESS_STATUSES =
            Set.of("NOT_STARTED", "IN_PROGRESS", "COMPLETED", "REVIEW_NEEDED");
    // Moments always come back as UTC with milliseconds, the way JavaScript writes them.
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private final StorageConfig config;
    private final ConnectionPool pool;

    public MySqlStorageProvider(StorageConfig config, ConnectionPool pool) {
        this.config = config;
        this.pool = pool;
    }

    @Override
    public String name() {
        return "mysql";
    }

    // Connection and transactions ------------------------------------------------

    private Connection connect() throws StorageException {
        return pool.get();
    }

    private interface Read<T> {
        T run(Connection connection) throws SQLException, StorageException;
    }

    private interface Write {
        void run(Connection connection) throws SQLException, StorageException;
    }

    private <T> T read(Read<T> query) throws StorageException {
        try (Connection connection = connect()) {
            return query.run(connection);
        } catch (SQLException e) {
            throw SqlErrors.translate(e, config);
        }
    }

    private void write(Write work) throws StorageException {
        try (Connection connection = connect()) {
            connection.setAutoCommit(false);

            try {
                work.run(connection);
                connection.commit();
            } catch (SQLException | StorageException | RuntimeException e) {
                try {
                    connection.rollback();
                } catch (SQLException ignored) {
                    // The original failure is the one worth reporting.
                }

                if (e instanceof SQLException sql) {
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

    // Validation of what arrives ------------------------------------------------------

    private static StorageException invalid(String message) {
        return new StorageException(StorageErrorCode.INVALID_DATA, message);
    }

    private static JsonNode object(JsonNode section, String what) throws StorageException {
        if (section == null || section.isMissingNode() || section.isNull()) {
            return JSON.objectNode();
        }

        if (!section.isObject()) {
            throw invalid(what + " must be an object");
        }

        return section;
    }

    private static String id(String value, String what) throws StorageException {
        if (value == null || value.isBlank() || value.length() > MAX_ID_LENGTH) {
            throw invalid(what + " must be a text of 1 to " + MAX_ID_LENGTH + " characters");
        }

        return value;
    }

    private static String text(JsonNode node, String field) throws StorageException {
        JsonNode value = node.path(field);

        if (!value.isTextual()) {
            throw invalid("'" + field + "' must be a text");
        }

        return value.asText();
    }

    private static double number(JsonNode node, String field) throws StorageException {
        JsonNode value = node.path(field);

        if (!value.isNumber()) {
            throw invalid("'" + field + "' must be a number");
        }

        return value.asDouble();
    }

    private static int count(JsonNode node, String field) throws StorageException {
        JsonNode value = node.path(field);

        if (!value.isIntegralNumber() || value.asLong() < 0 || value.asLong() > Integer.MAX_VALUE) {
            throw invalid("'" + field + "' must be a whole number");
        }

        return value.asInt();
    }

    private static boolean flag(JsonNode node, String field) throws StorageException {
        JsonNode value = node.path(field);

        if (!value.isBoolean()) {
            throw invalid("'" + field + "' must be true or false");
        }

        return value.asBoolean();
    }

    // A moment, or null when absent (only when optional).
    private static LocalDateTime moment(JsonNode node, String field, boolean required) throws StorageException {
        JsonNode value = node.path(field);

        if (value.isMissingNode() || value.isNull()) {
            if (required) {
                throw invalid("'" + field + "' is required");
            }

            return null;
        }

        if (!value.isTextual()) {
            throw invalid("'" + field + "' must be an ISO 8601 moment");
        }

        try {
            return LocalDateTime.ofInstant(Instant.parse(value.asText()), ZoneOffset.UTC);
        } catch (DateTimeParseException e) {
            throw invalid("'" + field + "' is not a valid ISO 8601 moment: " + value.asText());
        }
    }

    private static String format(LocalDateTime moment) {
        return moment == null ? null : ISO.format(moment);
    }

    // Writing ------------------------------------------------------------------------------

    private void writeProgress(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode root = object(section, "progress");
        JsonNode concepts = object(root.path("concepts"), "progress.concepts");
        String last = root.path("lastConceptId").isTextual() ? root.path("lastConceptId").asText() : null;

        deleteOwned(connection, "progress", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO progress (concept_id, current_seconds, duration_seconds, watched_percent, status, "
                        + "is_last_played, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(concepts)) {
                JsonNode record = entry.getValue();
                String status = text(record, "status");

                if (!PROGRESS_STATUSES.contains(status)) {
                    throw invalid("progress status '" + status + "' is not valid");
                }

                insert.setString(1, id(entry.getKey(), "concept id"));
                insert.setDouble(2, number(record, "currentTime"));
                insert.setDouble(3, number(record, "duration"));
                insert.setDouble(4, number(record, "watchedPercent"));
                insert.setString(5, status);
                insert.setBoolean(6, entry.getKey().equals(last));
                insert.setString(7, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }
    }

    private void writeTimeline(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode root = object(section, "timeline");
        JsonNode lessons = root.path("lessons");

        if (!lessons.isMissingNode() && !lessons.isArray()) {
            throw invalid("timeline.lessons must be a list");
        }

        deleteOwned(connection, "timeline_events", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO timeline_events (concept_id, event_type, occurred_at, user_id) VALUES (?, ?, ?, ?)")) {
            for (JsonNode lesson : lessons) {
                String conceptId = id(text(lesson, "conceptId"), "concept id");
                addEvent(insert, userId, conceptId, "lesson_started", moment(lesson, "startedAt", false));
                addEvent(insert, userId, conceptId, "lesson_completed", moment(lesson, "completedAt", false));
            }

            insert.executeBatch();
        }
    }

    private static void addEvent(PreparedStatement insert, String userId, String conceptId, String type,
            LocalDateTime at) throws SQLException {
        if (at != null) {
            insert.setString(1, conceptId);
            insert.setString(2, type);
            insert.setObject(3, at);
            insert.setString(4, userId);
            insert.addBatch();
        }
    }

    private void writeReviews(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode root = object(section, "reviews");
        JsonNode schedule = object(root.path("schedule"), "reviews.schedule");
        JsonNode history = object(root.path("history"), "reviews.history");

        for (Map.Entry<String, JsonNode> entry : entries(history)) {
            if (!schedule.has(entry.getKey())) {
                throw invalid("review history of '" + entry.getKey() + "' has no schedule record");
            }
        }

        deleteOwned(connection, "review_history", userId);
        deleteOwned(connection, "review_schedule", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO review_schedule (concept_id, last_reviewed_at, last_interaction_at, review_count, "
                        + "successful_reviews, failed_reviews, review_score, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(schedule)) {
                JsonNode record = entry.getValue();

                insert.setString(1, id(entry.getKey(), "concept id"));
                insert.setObject(2, moment(record, "lastReviewedAt", false));
                insert.setObject(3, moment(record, "lastInteractionAt", false));
                insert.setInt(4, count(record, "reviewCount"));
                insert.setInt(5, count(record, "successfulReviews"));
                insert.setInt(6, count(record, "failedReviews"));
                insert.setDouble(7, number(record, "reviewScore"));
                insert.setString(8, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO review_history (concept_id, reviewed_at, outcome, correct, total, score_before, "
                        + "score_after, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(history)) {
                if (!entry.getValue().isArray()) {
                    throw invalid("review history of '" + entry.getKey() + "' must be a list");
                }

                for (JsonNode item : entry.getValue()) {
                    String outcome = text(item, "outcome");

                    if (!outcome.equals("passed") && !outcome.equals("failed")) {
                        throw invalid("review outcome '" + outcome + "' is not valid");
                    }

                    insert.setString(1, entry.getKey());
                    insert.setObject(2, moment(item, "at", true));
                    insert.setString(3, outcome);
                    insert.setInt(4, count(item, "correct"));
                    insert.setInt(5, count(item, "total"));
                    insert.setDouble(6, number(item, "scoreBefore"));
                    insert.setDouble(7, number(item, "scoreAfter"));
                    insert.setString(8, userId);
                insert.addBatch();
                }
            }

            insert.executeBatch();
        }
    }

    private void writeExercises(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode results = object(object(section, "practice").path("results"), "practice.results");

        deleteOwned(connection, "exercise_attempts", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO exercise_attempts (exercise_id, concept_id, correct, attempts, score, last_answer, "
                        + "last_attempt_at, fingerprint, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(results)) {
                JsonNode result = entry.getValue();

                insert.setString(1, id(entry.getKey(), "exercise id"));
                insert.setString(2, result.path("conceptId").isTextual() ? result.path("conceptId").asText() : null);
                insert.setBoolean(3, flag(result, "correct"));
                insert.setInt(4, count(result, "attempts"));
                insert.setDouble(5, number(result, "score"));
                insert.setString(6, text(result, "lastAnswer"));
                insert.setObject(7, moment(result, "lastAttemptAt", true));
                insert.setString(8, result.path("exerciseFingerprint").isTextual()
                        ? result.path("exerciseFingerprint").asText() : null);
                insert.setString(9, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }
    }

    private void writeXp(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode awards = object(object(section, "xp").path("awards"), "xp.awards");

        deleteOwned(connection, "xp_history", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO xp_history (exercise_id, points, fingerprint, awarded_at, user_id) VALUES (?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(awards)) {
                JsonNode award = entry.getValue();

                insert.setString(1, id(entry.getKey(), "exercise id"));
                insert.setDouble(2, number(award, "points"));
                insert.setString(3, award.path("exerciseFingerprint").isTextual()
                        ? award.path("exerciseFingerprint").asText() : null);
                insert.setObject(4, moment(award, "awardedAt", false));
                insert.setString(5, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }
    }

    private void writeMastery(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode root = object(section, "mastery");
        JsonNode concepts = object(root.path("concepts"), "mastery.concepts");
        LocalDateTime snapshotAt = moment(root, "snapshotAt", true);

        deleteOwned(connection, "mastery", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO mastery (concept_id, percentage, status, video_completed, practice_correct, "
                        + "practice_total, review_passed, review_total, xp_earned, xp_available, snapshot_at, user_id) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(concepts)) {
                JsonNode record = entry.getValue();

                insert.setString(1, id(entry.getKey(), "concept id"));
                insert.setInt(2, count(record, "percentage"));
                insert.setString(3, text(record, "status"));
                insert.setBoolean(4, flag(record, "videoCompleted"));
                insert.setInt(5, count(record, "practiceCorrect"));
                insert.setInt(6, count(record, "practiceTotal"));
                insert.setInt(7, count(record, "reviewPassed"));
                insert.setInt(8, count(record, "reviewTotal"));
                insert.setInt(9, count(record, "xpEarned"));
                insert.setInt(10, count(record, "xpAvailable"));
                insert.setObject(11, snapshotAt);
                insert.setString(12, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }
    }

    private void writeNotes(Connection connection, String userId, JsonNode section) throws SQLException, StorageException {
        JsonNode concepts = object(object(section, "notes").path("concepts"), "notes.concepts");

        deleteOwned(connection, "notes", userId);

        try (PreparedStatement insert = connection.prepareStatement(
                "INSERT INTO notes (concept_id, content, user_id) VALUES (?, ?, ?)")) {
            for (Map.Entry<String, JsonNode> entry : entries(concepts)) {
                if (!entry.getValue().isTextual()) {
                    throw invalid("a note must be a text");
                }

                if (entry.getValue().asText().isBlank()) {
                    continue;
                }

                insert.setString(1, id(entry.getKey(), "concept id"));
                insert.setString(2, entry.getValue().asText());
                insert.setString(3, userId);
                insert.addBatch();
            }

            insert.executeBatch();
        }
    }

    // Reading ------------------------------------------------------------------------------

    private ObjectNode readProgress(Connection connection, String userId) throws SQLException {
        ObjectNode concepts = JSON.objectNode();
        String last = null;

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, current_seconds, duration_seconds, watched_percent, status, "
                                + "is_last_played FROM progress WHERE user_id = ? ORDER BY concept_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode record = concepts.putObject(rows.getString("concept_id"));

                record.put("currentTime", rows.getDouble("current_seconds"));
                record.put("duration", rows.getDouble("duration_seconds"));
                record.put("watchedPercent", rows.getDouble("watched_percent"));
                record.put("status", rows.getString("status"));

                if (rows.getBoolean("is_last_played")) {
                    last = rows.getString("concept_id");
                }
            }
        }

        ObjectNode section = JSON.objectNode();

        section.put("lastConceptId", last);
        section.set("concepts", concepts);

        return section;
    }

    private ObjectNode readTimeline(Connection connection, String userId) throws SQLException {
        Map<String, ObjectNode> byConcept = new java.util.LinkedHashMap<>();

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, event_type, occurred_at FROM timeline_events WHERE user_id = ? ORDER BY concept_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode lesson = byConcept.computeIfAbsent(rows.getString("concept_id"), key -> {
                    ObjectNode node = JSON.objectNode();

                    node.put("conceptId", key);

                    return node;
                });
                String field = rows.getString("event_type").equals("lesson_started") ? "startedAt" : "completedAt";

                lesson.put(field, format(rows.getObject("occurred_at", LocalDateTime.class)));
            }
        }

        ArrayNode lessons = JSON.arrayNode();

        byConcept.values().forEach(lessons::add);

        ObjectNode section = JSON.objectNode();

        section.set("lessons", lessons);

        return section;
    }

    private ObjectNode readReviews(Connection connection, String userId) throws SQLException {
        ObjectNode schedule = JSON.objectNode();
        ObjectNode history = JSON.objectNode();

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, last_reviewed_at, last_interaction_at, review_count, successful_reviews, "
                                + "failed_reviews, review_score FROM review_schedule WHERE user_id = ? ORDER BY concept_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode record = schedule.putObject(rows.getString("concept_id"));

                record.put("lastReviewedAt", format(rows.getObject("last_reviewed_at", LocalDateTime.class)));
                record.put("lastInteractionAt", format(rows.getObject("last_interaction_at", LocalDateTime.class)));
                record.put("reviewCount", rows.getInt("review_count"));
                record.put("successfulReviews", rows.getInt("successful_reviews"));
                record.put("failedReviews", rows.getInt("failed_reviews"));
                record.put("reviewScore", rows.getDouble("review_score"));
            }
        }

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, reviewed_at, outcome, correct, total, score_before, score_after "
                                + "FROM review_history WHERE user_id = ? ORDER BY concept_id, reviewed_at, id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                String conceptId = rows.getString("concept_id");
                ArrayNode entries = history.has(conceptId) ? (ArrayNode) history.get(conceptId)
                        : history.putArray(conceptId);
                ObjectNode item = entries.addObject();

                item.put("at", format(rows.getObject("reviewed_at", LocalDateTime.class)));
                item.put("outcome", rows.getString("outcome"));
                item.put("correct", rows.getInt("correct"));
                item.put("total", rows.getInt("total"));
                item.put("scoreBefore", rows.getDouble("score_before"));
                item.put("scoreAfter", rows.getDouble("score_after"));
            }
        }

        ObjectNode section = JSON.objectNode();

        section.set("history", history);
        section.set("schedule", schedule);

        return section;
    }

    private ObjectNode readExercises(Connection connection, String userId) throws SQLException {
        ObjectNode results = JSON.objectNode();

        try (PreparedStatement statement = scoped(connection,
                        "SELECT exercise_id, concept_id, correct, attempts, score, last_answer, last_attempt_at, "
                                + "fingerprint FROM exercise_attempts WHERE user_id = ? ORDER BY exercise_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode result = results.putObject(rows.getString("exercise_id"));

                if (rows.getString("concept_id") != null) {
                    result.put("conceptId", rows.getString("concept_id"));
                }

                result.put("correct", rows.getBoolean("correct"));
                result.put("attempts", rows.getInt("attempts"));
                result.put("score", rows.getDouble("score"));
                result.put("lastAnswer", rows.getString("last_answer"));
                result.put("lastAttemptAt", format(rows.getObject("last_attempt_at", LocalDateTime.class)));

                if (rows.getString("fingerprint") != null) {
                    result.put("exerciseFingerprint", rows.getString("fingerprint"));
                }
            }
        }

        ObjectNode section = JSON.objectNode();

        section.set("results", results);

        return section;
    }

    private ObjectNode readXp(Connection connection, String userId) throws SQLException {
        ObjectNode awards = JSON.objectNode();

        try (PreparedStatement statement = scoped(connection,
                        "SELECT exercise_id, points, fingerprint, awarded_at FROM xp_history WHERE user_id = ? ORDER BY exercise_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode award = awards.putObject(rows.getString("exercise_id"));

                award.put("points", rows.getDouble("points"));

                if (rows.getString("fingerprint") != null) {
                    award.put("exerciseFingerprint", rows.getString("fingerprint"));
                }

                LocalDateTime at = rows.getObject("awarded_at", LocalDateTime.class);

                if (at != null) {
                    award.put("awardedAt", format(at));
                }
            }
        }

        ObjectNode section = JSON.objectNode();

        section.set("awards", awards);

        return section;
    }

    private ObjectNode readMastery(Connection connection, String userId) throws SQLException {
        ObjectNode concepts = JSON.objectNode();
        String snapshotAt = null;

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, percentage, status, video_completed, practice_correct, practice_total, "
                                + "review_passed, review_total, xp_earned, xp_available, snapshot_at "
                                + "FROM mastery WHERE user_id = ? ORDER BY concept_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                ObjectNode record = concepts.putObject(rows.getString("concept_id"));

                record.put("percentage", rows.getInt("percentage"));
                record.put("status", rows.getString("status"));
                record.put("videoCompleted", rows.getBoolean("video_completed"));
                record.put("practiceCorrect", rows.getInt("practice_correct"));
                record.put("practiceTotal", rows.getInt("practice_total"));
                record.put("reviewPassed", rows.getInt("review_passed"));
                record.put("reviewTotal", rows.getInt("review_total"));
                record.put("xpEarned", rows.getInt("xp_earned"));
                record.put("xpAvailable", rows.getInt("xp_available"));
                snapshotAt = format(rows.getObject("snapshot_at", LocalDateTime.class));
            }
        }

        ObjectNode section = JSON.objectNode();

        section.put("snapshotAt", snapshotAt == null ? format(LocalDateTime.now(ZoneOffset.UTC)) : snapshotAt);
        section.set("concepts", concepts);

        return section;
    }

    private ObjectNode readNotes(Connection connection, String userId) throws SQLException {
        ObjectNode concepts = JSON.objectNode();

        try (PreparedStatement statement = scoped(connection,
                        "SELECT concept_id, content FROM notes WHERE user_id = ? ORDER BY concept_id", userId);
                ResultSet rows = statement.executeQuery()) {
            while (rows.next()) {
                concepts.put(rows.getString("concept_id"), rows.getString("content"));
            }
        }

        ObjectNode section = JSON.objectNode();

        section.set("concepts", concepts);

        return section;
    }

    // Helpers --------------------------------------------------------------------------------

    // Every statement of this class is about one user's rows: the user is always a
    // parameter, never part of the text, and no statement runs without it.
    private static void deleteOwned(Connection connection, String table, String userId) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement("DELETE FROM " + table + " WHERE user_id = ?")) {
            statement.setString(1, userId);
            statement.executeUpdate();
        }
    }

    private static PreparedStatement scoped(Connection connection, String sql, String userId) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);

        statement.setString(1, userId);
        return statement;
    }

    private static List<Map.Entry<String, JsonNode>> entries(JsonNode object) {
        List<Map.Entry<String, JsonNode>> list = new ArrayList<>();
        Iterator<Map.Entry<String, JsonNode>> fields = object.fields();

        fields.forEachRemaining(list::add);

        return list;
    }

    // Sync model v3 (com.devlife.sync) ---------------------------------------------------------

    // The pool the sync service takes its transactions from: one transaction covers the versioned records, the
    // change feed and the learner tables, so they can never disagree.
    public ConnectionPool pool() {
        return pool;
    }

    // The learner tables of one user, read inside the caller's transaction (used to build the versioned records
    // of a user that existed before sync model v3).
    public JsonNode snapshotOf(Connection connection, String userId) throws SQLException {
        ObjectNode snapshot = JSON.objectNode();

        snapshot.set("progress", readProgress(connection, userId));
        snapshot.set("reviews", readReviews(connection, userId));
        snapshot.set("practice", readExercises(connection, userId));
        snapshot.set("mastery", readMastery(connection, userId));
        snapshot.set("timeline", readTimeline(connection, userId));
        snapshot.set("xp", readXp(connection, userId));
        snapshot.set("notes", readNotes(connection, userId));

        return snapshot;
    }

    // Rewrites one section of the learner tables from the versioned records, inside the caller's transaction.
    public void materialise(Connection connection, String userId, String section, JsonNode data)
            throws SQLException, StorageException {
        switch (section) {
            case "progress" -> writeProgress(connection, userId, data);
            case "timeline" -> writeTimeline(connection, userId, data);
            case "reviews" -> writeReviews(connection, userId, data);
            case "practice" -> writeExercises(connection, userId, data);
            case "xp" -> writeXp(connection, userId, data);
            case "mastery" -> writeMastery(connection, userId, data);
            case "notes" -> writeNotes(connection, userId, data);
            default -> throw invalid("unknown section '" + section + "'");
        }
    }

    // The same rules the writers apply, for one record, so a bad record is refused on its own (REJECTED) instead
    // of failing the whole batch when the learner tables are rewritten.
    public static void validateRecord(String section, String key, JsonNode value) throws StorageException {
        id(key, "record key");

        if (section.equals("progress") && key.equals("@last")) {
            text(value, "conceptId");
            return;
        }

        if (value == null || !value.isObject()) {
            throw invalid("a " + section + " record must be an object");
        }

        switch (section) {
            case "progress" -> {
                if (!PROGRESS_STATUSES.contains(text(value, "status"))) {
                    throw invalid("progress status is not valid");
                }

                number(value, "currentTime");
                number(value, "duration");
                number(value, "watchedPercent");
            }
            case "timeline" -> {
                moment(value, "startedAt", false);
                moment(value, "completedAt", false);
            }
            case "reviews" -> {
                JsonNode schedule = value.path("schedule");

                if (!schedule.isObject()) {
                    throw invalid("a review record needs its schedule");
                }

                moment(schedule, "lastReviewedAt", false);
                moment(schedule, "lastInteractionAt", false);
                count(schedule, "reviewCount");
                count(schedule, "successfulReviews");
                count(schedule, "failedReviews");
                number(schedule, "reviewScore");

                if (!value.path("history").isArray()) {
                    throw invalid("review history must be a list");
                }

                for (JsonNode item : value.path("history")) {
                    String outcome = text(item, "outcome");

                    if (!outcome.equals("passed") && !outcome.equals("failed")) {
                        throw invalid("review outcome '" + outcome + "' is not valid");
                    }

                    moment(item, "at", true);
                    count(item, "correct");
                    count(item, "total");
                    number(item, "scoreBefore");
                    number(item, "scoreAfter");
                }
            }
            case "practice" -> {
                flag(value, "correct");
                count(value, "attempts");
                number(value, "score");
                text(value, "lastAnswer");
                moment(value, "lastAttemptAt", true);
            }
            case "xp" -> {
                number(value, "points");
                moment(value, "awardedAt", false);
            }
            case "mastery" -> {
                count(value, "percentage");
                text(value, "status");
                flag(value, "videoCompleted");

                for (String field : List.of("practiceCorrect", "practiceTotal", "reviewPassed", "reviewTotal", "xpEarned", "xpAvailable")) {
                    count(value, field);
                }
            }
            case "notes" -> throw invalid("a note is a text");
            default -> throw invalid("unknown section '" + section + "'");
        }
    }

    public static void validateKey(String key) throws StorageException {
        id(key, "record key");
    }

    public static void validateNote(JsonNode value) throws StorageException {
        if (value == null || !value.isTextual()) {
            throw invalid("a note must be a text");
        }
    }

    // Public API ---------------------------------------------------------------------------------

    @Override
    public JsonNode loadProgress(String userId) throws StorageException {
        return read(connection -> readProgress(connection, userId));
    }

    @Override
    public void saveProgress(String userId, JsonNode progress) throws StorageException {
        write(connection -> writeProgress(connection, userId, progress));
    }

    @Override
    public JsonNode loadTimeline(String userId) throws StorageException {
        return read(connection -> readTimeline(connection, userId));
    }

    @Override
    public void saveTimeline(String userId, JsonNode timeline) throws StorageException {
        write(connection -> writeTimeline(connection, userId, timeline));
    }

    @Override
    public JsonNode loadReviews(String userId) throws StorageException {
        return read(connection -> readReviews(connection, userId));
    }

    @Override
    public void saveReviews(String userId, JsonNode reviews) throws StorageException {
        write(connection -> writeReviews(connection, userId, reviews));
    }

    @Override
    public JsonNode loadExercises(String userId) throws StorageException {
        return read(connection -> readExercises(connection, userId));
    }

    @Override
    public void saveExercises(String userId, JsonNode practice) throws StorageException {
        write(connection -> writeExercises(connection, userId, practice));
    }

    @Override
    public JsonNode loadXp(String userId) throws StorageException {
        return read(connection -> readXp(connection, userId));
    }

    @Override
    public void saveXp(String userId, JsonNode xp) throws StorageException {
        write(connection -> writeXp(connection, userId, xp));
    }

    @Override
    public JsonNode loadMastery(String userId) throws StorageException {
        return read(connection -> readMastery(connection, userId));
    }

    @Override
    public void saveMastery(String userId, JsonNode mastery) throws StorageException {
        write(connection -> writeMastery(connection, userId, mastery));
    }

    @Override
    public JsonNode loadNotes(String userId) throws StorageException {
        return read(connection -> readNotes(connection, userId));
    }

    @Override
    public void saveNotes(String userId, JsonNode notes) throws StorageException {
        write(connection -> writeNotes(connection, userId, notes));
    }

    @Override
    public JsonNode loadSnapshot(String userId) throws StorageException {
        return read(connection -> {
            ObjectNode snapshot = JSON.objectNode();

            snapshot.put("version", BACKUP_VERSION);
            snapshot.put("createdAt", format(LocalDateTime.now(ZoneOffset.UTC)));
            snapshot.set("progress", readProgress(connection, userId));
            snapshot.set("reviews", readReviews(connection, userId));
            snapshot.set("practice", readExercises(connection, userId));
            snapshot.set("mastery", readMastery(connection, userId));
            snapshot.set("timeline", readTimeline(connection, userId));
            snapshot.set("xp", readXp(connection, userId));
            snapshot.set("notes", readNotes(connection, userId));

            return snapshot;
        });
    }

    @Override
    public void saveSnapshot(String userId, JsonNode snapshot) throws StorageException {
        if (snapshot == null || !snapshot.isObject()) {
            throw invalid("the snapshot must be an object");
        }

        for (String required : List.of("progress", "reviews", "practice", "timeline")) {
            if (!snapshot.has(required)) {
                throw invalid("the snapshot has no '" + required + "' section");
            }
        }

        // One transaction for every section. The order keeps the review
        // history behind its schedule. A section left out is left as it is.
        write(connection -> {
            writeProgress(connection, userId, snapshot.get("progress"));
            writeTimeline(connection, userId, snapshot.get("timeline"));
            writeReviews(connection, userId, snapshot.get("reviews"));
            writeExercises(connection, userId, snapshot.get("practice"));

            if (snapshot.has("mastery")) {
                writeMastery(connection, userId, snapshot.get("mastery"));
            }

            if (snapshot.has("xp")) {
                writeXp(connection, userId, snapshot.get("xp"));
            }

            if (snapshot.has("notes")) {
                writeNotes(connection, userId, snapshot.get("notes"));
            }
        });
    }

    @Override
    public StorageHealth health() {
        try (Connection connection = connect(); Statement statement = connection.createStatement();
                ResultSet rows = statement.executeQuery(
                        "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()")) {
            List<String> present = new ArrayList<>();

            while (rows.next()) {
                present.add(rows.getString(1).toLowerCase());
            }

            List<String> missing = java.util.stream.Stream.concat(TABLES.stream(), OWNERSHIP_TABLES.stream())
                    .filter(table -> !present.contains(table)).toList();

            if (!missing.isEmpty()) {
                return StorageHealth.error(name(), new StorageException(StorageErrorCode.MISSING_SCHEMA,
                        "Missing tables in '" + config.database() + "': " + String.join(", ", missing)
                                + ". Run the server with --init-schema."), missing);
            }

            return StorageHealth.ok(name());
        } catch (StorageException e) {
            return StorageHealth.error(name(), e, List.of());
        } catch (SQLException e) {
            return StorageHealth.error(name(), SqlErrors.translate(e, config), List.of());
        }
    }
}
