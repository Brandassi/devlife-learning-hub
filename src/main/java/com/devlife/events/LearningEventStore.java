package com.devlife.events;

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
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

// The learning event store (Sprint 26): what the learner DID, as immutable events in time.
//
//   * Append-only. This class only ever INSERTs and SELECTs learning_events; nothing updates or deletes a row.
//   * Idempotent. Every event has a client_id (the device's own id for it, or one derived from its content); sending
//     a batch again, as a device does after a lost answer, finds the events already there and changes nothing.
//   * Atomic. One batch is one transaction: the events that are valid are all stored or none is. An event that is not
//     valid is REJECTED on its own (and reported), it never fails the others.
//   * Owned. The user is the one the session proves and the device is the session's own; the request names neither.
//   * READ COMMITTED, like the sync transactions (no gap locks: two users storing events at once never wait on each
//     other), with a retry for the two things that are expected under concurrency: a deadlock, and the same batch
//     arriving twice at the same moment (the second one then finds the first one's events and stores nothing).
public final class LearningEventStore {

    public static final int MAX_BATCH = 200;
    // An offline device sends late: events up to this old are stored; a clock far in the future is not.
    private static final Duration MAX_AGE = Duration.ofDays(90);
    private static final Duration MAX_FUTURE = Duration.ofMinutes(10);
    private static final Duration MAX_RANGE = Duration.ofDays(366);
    private static final Pattern CLIENT_ID = Pattern.compile("^[A-Za-z0-9._:-]{8,64}$");
    private static final int MYSQL_DEADLOCK = 1213;
    private static final int MYSQL_DUPLICATE = 1062;
    private static final int MAX_ATTEMPTS = 3;
    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");

    private final StorageConfig config;
    private final ConnectionPool pool;
    private final ObjectMapper mapper = new ObjectMapper();

    // Since the bridge started, for the platform health.
    private final AtomicLong batches = new AtomicLong();
    private final AtomicLong accepted = new AtomicLong();
    private final AtomicLong duplicates = new AtomicLong();
    private final AtomicLong rejected = new AtomicLong();

    public LearningEventStore(StorageConfig config, ConnectionPool pool) {
        this.config = config;
        this.pool = pool;
    }

    // Plumbing ----------------------------------------------------------------------------------------------

    private interface Work<T> {
        T run(Connection db) throws SQLException, StorageException;
    }

    private static final class Retry extends RuntimeException {
        private final SQLException cause;

        Retry(SQLException cause) {
            super(cause);
            this.cause = cause;
        }
    }

    private <T> T transaction(Work<T> work) throws StorageException {
        for (int attempt = 1;; attempt += 1) {
            try {
                return once(work);
            } catch (Retry e) {
                if (attempt >= MAX_ATTEMPTS) {
                    throw SqlErrors.translate(e.cause, config);
                }

                RuntimeLog.warn("events-retry", "transação de eventos repetida (tentativa " + (attempt + 1) + "): " + e.cause.getErrorCode());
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
        return moment == null ? null : ISO.format(moment);
    }

    // Reading what arrives ---------------------------------------------------------------------------------

    // One event of a batch, checked and normalised.
    private record Prepared(int index, String clientId, String type, String conceptId, LocalDateTime occurredAt, String payload) {
    }

    private record Verdict(int index, String clientId, String status, String error) {
    }

    private static Instant parseMoment(JsonNode value) throws StorageException {
        if (!value.isTextual()) {
            throw invalid("occurredAt must be an ISO 8601 moment");
        }

        try {
            return Instant.parse(value.asText());
        } catch (DateTimeParseException first) {
            try {
                return OffsetDateTime.parse(value.asText()).toInstant();
            } catch (DateTimeParseException second) {
                throw invalid("occurredAt is not a valid ISO 8601 moment: " + value.asText());
            }
        }
    }

    private String derivedId(String deviceId, String type, String conceptId, Instant at, String payload) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(String.join("|", String.valueOf(deviceId), type, String.valueOf(conceptId), at.toString(), payload)
                    .getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder("d-");

            for (int i = 0; i < 20; i += 1) {
                hex.append(String.format("%02x", hash[i]));
            }

            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private Prepared prepare(int index, JsonNode item, String deviceId, Instant now) throws StorageException {
        if (!item.isObject()) {
            throw invalid("an event must be an object");
        }

        if (!item.path("eventType").isTextual()) {
            throw invalid("eventType must be a text");
        }

        String type = item.path("eventType").asText();
        String concept = item.path("conceptId").isTextual() ? item.path("conceptId").asText() : null;

        if (item.has("conceptId") && !item.path("conceptId").isNull() && !item.path("conceptId").isTextual()) {
            throw invalid("conceptId must be a text");
        }

        Instant at = parseMoment(item.path("occurredAt"));

        if (at.isAfter(now.plus(MAX_FUTURE))) {
            throw invalid("occurredAt is in the future");
        }

        if (at.isBefore(now.minus(MAX_AGE))) {
            throw invalid("occurredAt is older than " + MAX_AGE.toDays() + " days");
        }

        JsonNode payload = item.has("payload") && !item.path("payload").isNull() ? item.path("payload") : JSON.objectNode();

        LearningEventSchema.validate(type, concept, payload);

        String canonical;

        try {
            canonical = mapper.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw invalid("payload could not be read");
        }

        if (canonical.getBytes(StandardCharsets.UTF_8).length > LearningEventSchema.MAX_PAYLOAD_BYTES) {
            throw invalid("payload is larger than " + LearningEventSchema.MAX_PAYLOAD_BYTES + " bytes");
        }

        String clientId;

        if (item.has("id") && !item.path("id").isNull()) {
            if (!item.path("id").isTextual() || !CLIENT_ID.matcher(item.path("id").asText()).matches()) {
                throw invalid("id must be 8 to 64 characters: letters, digits and . _ : -");
            }

            clientId = item.path("id").asText();
        } else {
            clientId = derivedId(deviceId, type, concept, at, canonical);
        }

        return new Prepared(index, clientId, type, concept == null || concept.isBlank() ? null : concept,
                LocalDateTime.ofInstant(at, ZoneOffset.UTC), canonical);
    }

    // Writing ------------------------------------------------------------------------------------------------

    // POST /api/events/batch: a list of events (or {events:[...]}). Answers every event: ACCEPTED, DUPLICATE (already
    // stored) or REJECTED (with the reason), so the device knows what it can forget.
    public ObjectNode ingest(String userId, String deviceId, JsonNode body) throws StorageException {
        JsonNode list = body != null && body.isArray() ? body : body == null ? null : body.path("events");

        if (list == null || !list.isArray()) {
            throw invalid("send a list of events, or {\"events\": [...]}");
        }

        if (list.size() > MAX_BATCH) {
            throw new StorageException(StorageErrorCode.PAYLOAD_TOO_LARGE, "At most " + MAX_BATCH + " events per batch");
        }

        Instant now = Instant.now();
        List<Prepared> valid = new ArrayList<>();
        List<Verdict> verdicts = new ArrayList<>();
        Set<String> inBatch = new HashSet<>();

        for (int index = 0; index < list.size(); index += 1) {
            try {
                Prepared event = prepare(index, list.get(index), deviceId, now);

                if (!inBatch.add(event.clientId())) {
                    verdicts.add(new Verdict(index, event.clientId(), "DUPLICATE", null));
                } else {
                    valid.add(event);
                }
            } catch (StorageException e) {
                String id = list.get(index).path("id").isTextual() ? list.get(index).path("id").asText() : null;

                verdicts.add(new Verdict(index, id, "REJECTED", e.getMessage()));
            }
        }

        Set<String> stored = valid.isEmpty() ? Set.of() : transaction(db -> store(db, userId, deviceId, valid, now));

        for (Prepared event : valid) {
            verdicts.add(new Verdict(event.index(), event.clientId(), stored.contains(event.clientId()) ? "ACCEPTED" : "DUPLICATE", null));
        }

        verdicts.sort((a, b) -> Integer.compare(a.index(), b.index()));

        long newCount = verdicts.stream().filter(v -> v.status().equals("ACCEPTED")).count();
        long duplicateCount = verdicts.stream().filter(v -> v.status().equals("DUPLICATE")).count();
        long rejectedCount = verdicts.stream().filter(v -> v.status().equals("REJECTED")).count();

        batches.incrementAndGet();
        accepted.addAndGet(newCount);
        duplicates.addAndGet(duplicateCount);
        rejected.addAndGet(rejectedCount);

        if (rejectedCount > 0) {
            Verdict first = verdicts.stream().filter(v -> v.status().equals("REJECTED")).findFirst().orElseThrow();

            RuntimeLog.warn("events-rejected", rejectedCount + " evento(s) recusado(s) de " + list.size() + " (usuário "
                    + userId.substring(0, Math.min(8, userId.length())) + "): " + first.error());
        }

        ObjectNode out = JSON.objectNode();
        ArrayNode results = out.putArray("results");

        for (Verdict verdict : verdicts) {
            ObjectNode item = results.addObject();

            item.put("index", verdict.index());
            item.put("id", verdict.clientId());
            item.put("status", verdict.status());

            if (verdict.error() != null) {
                item.put("error", verdict.error());
            }
        }

        out.put("accepted", newCount);
        out.put("duplicates", duplicateCount);
        out.put("rejected", rejectedCount);
        out.put("receivedAt", iso(LocalDateTime.ofInstant(now, ZoneOffset.UTC)));

        return out;
    }

    // Inside the transaction: which of these are already stored, and the rest inserted. Returns the client ids it stored.
    private Set<String> store(Connection db, String userId, String deviceId, List<Prepared> events, Instant now) throws SQLException {
        Set<String> existing = new HashSet<>();
        StringBuilder marks = new StringBuilder();

        for (int i = 0; i < events.size(); i += 1) {
            marks.append(i == 0 ? "?" : ",?");
        }

        try (PreparedStatement q = db.prepareStatement(
                "SELECT client_id FROM learning_events WHERE user_id = ? AND client_id IN (" + marks + ")")) {
            q.setString(1, userId);

            for (int i = 0; i < events.size(); i += 1) {
                q.setString(i + 2, events.get(i).clientId());
            }

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    existing.add(rows.getString(1));
                }
            }
        }

        Set<String> stored = new HashSet<>();
        LocalDateTime received = LocalDateTime.ofInstant(now, ZoneOffset.UTC);

        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO learning_events (user_id, client_id, device_id, event_type, concept_id, occurred_at, received_at, payload)"
                        + " VALUES (?,?,?,?,?,?,?,?)")) {
            for (Prepared event : events) {
                if (existing.contains(event.clientId())) {
                    continue;
                }

                q.setString(1, userId);
                q.setString(2, event.clientId());
                q.setString(3, deviceId);
                q.setString(4, event.type());
                q.setString(5, event.conceptId());
                q.setObject(6, event.occurredAt());
                q.setObject(7, received);
                q.setString(8, event.payload());
                q.addBatch();
                stored.add(event.clientId());
            }

            if (!stored.isEmpty()) {
                q.executeBatch();
            }
        }

        return stored;
    }

    // Reading ------------------------------------------------------------------------------------------------

    // GET /api/events/summary?since=&until=: what this user did in the period (by default since the start of today, UTC).
    public ObjectNode summary(String userId, String since, String until) throws StorageException {
        Instant now = Instant.now();
        Instant from;
        Instant to;

        try {
            from = since == null || since.isBlank() ? now.truncatedTo(java.time.temporal.ChronoUnit.DAYS) : parseMoment(JSON.textNode(since));
            to = until == null || until.isBlank() ? now : parseMoment(JSON.textNode(until));
        } catch (StorageException e) {
            throw invalid("since and until must be ISO 8601 moments (" + e.getMessage() + ")");
        }

        if (!to.isAfter(from)) {
            throw invalid("until must be after since");
        }

        if (Duration.between(from, to).compareTo(MAX_RANGE) > 0) {
            throw invalid("the period is longer than " + MAX_RANGE.toDays() + " days");
        }

        LocalDateTime start = LocalDateTime.ofInstant(from, ZoneOffset.UTC);
        LocalDateTime end = LocalDateTime.ofInstant(to, ZoneOffset.UTC);

        return transaction(db -> {
            Map<String, Long> byType = new LinkedHashMap<>();

            LearningEventSchema.TYPES.forEach(type -> byType.put(type, 0L));

            long focusSeconds = 0;
            long total = 0;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT event_type, COUNT(*), COALESCE(SUM(CASE WHEN event_type = 'SESSION_FOCUS_TICK'"
                            + " THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.seconds')) AS UNSIGNED) END), 0)"
                            + " FROM learning_events WHERE user_id = ? AND occurred_at >= ? AND occurred_at < ? GROUP BY event_type")) {
                q.setString(1, userId);
                q.setObject(2, start);
                q.setObject(3, end);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        byType.put(rows.getString(1), rows.getLong(2));
                        total += rows.getLong(2);
                        focusSeconds += rows.getLong(3);
                    }
                }
            }

            ArrayNode concepts = JSON.arrayNode();
            long touched = 0;
            LocalDateTime last = null;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT concept_id, COUNT(*), MAX(occurred_at) FROM learning_events WHERE user_id = ? AND occurred_at >= ?"
                            + " AND occurred_at < ? AND concept_id IS NOT NULL GROUP BY concept_id ORDER BY COUNT(*) DESC, concept_id LIMIT 20")) {
                q.setString(1, userId);
                q.setObject(2, start);
                q.setObject(3, end);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode concept = concepts.addObject();

                        concept.put("conceptId", rows.getString(1));
                        concept.put("events", rows.getLong(2));
                        concept.put("lastAt", iso(rows.getObject(3, LocalDateTime.class)));
                    }
                }
            }

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT COUNT(DISTINCT concept_id), MAX(occurred_at) FROM learning_events WHERE user_id = ? AND occurred_at >= ? AND occurred_at < ?")) {
                q.setString(1, userId);
                q.setObject(2, start);
                q.setObject(3, end);

                try (ResultSet rows = q.executeQuery()) {
                    rows.next();
                    touched = rows.getLong(1);
                    last = rows.getObject(2, LocalDateTime.class);
                }
            }

            ObjectNode out = JSON.objectNode();

            out.put("since", iso(start));
            out.put("until", iso(end));
            out.put("totalEvents", total);
            out.put("focusSeconds", focusSeconds);
            out.put("focusMinutes", Math.round(focusSeconds / 60.0));

            ObjectNode types = out.putObject("byType");

            byType.forEach(types::put);
            out.put("conceptsTouched", touched);
            out.set("concepts", concepts);
            out.put("lastEventAt", iso(last));

            return out;
        });
    }

    public ObjectNode focusTotal(String userId) throws StorageException {
        return transaction(db -> {
            long focusSeconds = 0;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT COALESCE(SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.seconds')) AS UNSIGNED)), 0)"
                            + " FROM learning_events WHERE user_id = ? AND event_type = 'SESSION_FOCUS_TICK'")) {
                q.setString(1, userId);

                try (ResultSet rows = q.executeQuery()) {
                    rows.next();
                    focusSeconds = rows.getLong(1);
                }
            }

            ObjectNode out = JSON.objectNode();

            out.put("focusSeconds", focusSeconds);
            return out;
        });
    }

    // For the platform health: how fast events are arriving (by when the bridge stored them, not when they happened:
    // an offline device sends old ones late) and what the bridge has done with them since it started.
    public Map<String, Object> statistics() {
        Map<String, Object> out = new HashMap<>();

        out.put("batches", batches.get());
        out.put("accepted", accepted.get());
        out.put("duplicates", duplicates.get());
        out.put("rejected", rejected.get());

        try {
            transaction(db -> {
                LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);

                try (PreparedStatement q = db.prepareStatement(
                        "SELECT COALESCE(SUM(received_at >= ?), 0), COALESCE(SUM(received_at >= ?), 0), MAX(received_at)"
                                + " FROM learning_events WHERE received_at >= ?")) {
                    q.setObject(1, now.minusMinutes(1));
                    q.setObject(2, now.minusMinutes(5));
                    q.setObject(3, now.minusMinutes(5));

                    try (ResultSet rows = q.executeQuery()) {
                        rows.next();
                        out.put("lastMinute", rows.getLong(1));
                        out.put("last5Minutes", rows.getLong(2));
                        out.put("lastReceivedAt", rows.getObject(3, LocalDateTime.class) == null ? "" : iso(rows.getObject(3, LocalDateTime.class)));
                    }
                }

                return null;
            });
        } catch (StorageException e) {
            out.put("error", e.code().name());
        }

        return out;
    }
}
