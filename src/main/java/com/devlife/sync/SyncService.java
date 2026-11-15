package com.devlife.sync;

import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.MySqlStorageProvider;
import com.devlife.persistence.SqlErrors;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.devlife.runtime.RuntimeLog;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

// Sync model v3 (Sprint 24), the server's side.
//
// What a user's data is, for synchronization: LOGICAL RECORDS (SyncRecords), each with a version
// (sync_records). Every accepted change gets the next sequence number of THAT USER (sync_changes) and moves
// the user's head (sync_cursors). A device keeps a watermark, the last sequence number it applied, and asks
// for what came after it; it sends what it changed as operations, each saying which version it was based on.
//
// Everything a batch does happens in ONE transaction while the user's cursor row is locked, so
//   * sequence numbers are handed out in order, without gaps, and become visible together (a reader can never
//     see seq 10 and miss a seq 9 that commits later),
//   * two batches of the same user are applied one after the other (never interleaved), and
//   * the learner tables the rest of the platform reads (backups, the old section API) are rewritten from the
//     records in the same transaction, so they can never disagree with them.
//
// Ownership: every statement is scoped by the user id the session proves; a device id only ever names a row
// of that user's own devices (foreign keys), and nothing here accepts a user id from a request.
public final class SyncService {

    public static final int MAX_OPERATIONS = 500;
    public static final int MAX_PAGE = 500;

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
    private static final Set<String> KINDS = Set.of("UPSERT", "DELETE");

    private final StorageConfig config;
    private final ConnectionPool pool;
    private final MySqlStorageProvider provider;
    private final ObjectMapper mapper = new ObjectMapper();

    public SyncService(StorageConfig config, ConnectionPool pool, MySqlStorageProvider provider) {
        this.config = config;
        this.pool = pool;
        this.provider = provider;
    }

    // Plumbing -----------------------------------------------------------------------------------------

    private interface Work<T> {
        T run(Connection db) throws SQLException, StorageException;
    }

    private static final int MYSQL_DEADLOCK = 1213;
    private static final int MAX_ATTEMPTS = 3;

    // One transaction. A deadlock (MySQL picked this transaction as the victim and rolled it back) is retried: every
    // piece of work here can be run again from the start, because operations are idempotent by their id.
    private <T> T transaction(Work<T> work) throws StorageException {
        for (int attempt = 1;; attempt += 1) {
            try {
                return transactionOnce(work);
            } catch (RetryableDeadlock e) {
                if (attempt >= MAX_ATTEMPTS) {
                    throw SqlErrors.translate(e.cause, config);
                }

                RuntimeLog.warn("sync-deadlock", "deadlock no MySQL; repetindo a transação (tentativa " + (attempt + 1) + ")");
            }
        }
    }

    private static final class RetryableDeadlock extends RuntimeException {
        private final SQLException cause;

        RetryableDeadlock(SQLException cause) {
            super(cause);
            this.cause = cause;
        }
    }

    private <T> T transactionOnce(Work<T> work) throws StorageException {
        try (Connection db = pool.get()) {
            db.setAutoCommit(false);
            // READ COMMITTED: no gap locks. Under REPEATABLE READ, two users saving at the same moment each lock the
            // same empty gap with their DELETE and then wait for each other's INSERT (a deadlock between different
            // users). The reads that must be consistent say so themselves: the feed is bounded by the head it read.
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
                    if (sql.getErrorCode() == MYSQL_DEADLOCK) {
                        throw new RetryableDeadlock(sql);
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

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    private static String iso(LocalDateTime moment) {
        return moment == null ? null : ISO.format(moment);
    }

    private JsonNode parse(String text) {
        if (text == null) {
            return null;
        }

        try {
            return mapper.readTree(text);
        } catch (IOException e) {
            return null;
        }
    }

    private static StorageException invalid(String message) {
        return new StorageException(StorageErrorCode.INVALID_DATA, message);
    }

    private static JsonNode withoutGamificationFields(String section, JsonNode value) {
        if (!"mastery".equals(section) || value == null || !value.isObject()) {
            return value;
        }

        ObjectNode clean = ((ObjectNode) value).deepCopy();

        clean.remove("xpEarned");
        clean.remove("xpAvailable");

        return clean;
    }

    // The cursor -----------------------------------------------------------------------------------------

    private static final class Cursor {
        long head;
        long min;
        int epoch;
        boolean backfilled;
    }

    private static Cursor readCursor(Connection db, String userId, boolean lock) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "SELECT head_seq, min_seq, epoch, backfilled FROM sync_cursors WHERE user_id = ?" + (lock ? " FOR UPDATE" : ""))) {
            q.setString(1, userId);

            try (ResultSet rows = q.executeQuery()) {
                if (!rows.next()) {
                    return null;
                }

                Cursor cursor = new Cursor();

                cursor.head = rows.getLong(1);
                cursor.min = rows.getLong(2);
                cursor.epoch = rows.getInt(3);
                cursor.backfilled = rows.getBoolean(4);

                return cursor;
            }
        }
    }

    // The user's cursor row, in a transaction of its own that commits at once. Creating it inside the locking
    // transaction makes two first batches of a new user wait on each other's gap lock (a deadlock), so the row is
    // always there before anyone locks it.
    private void ensureCursorRow(String userId) throws StorageException {
        if (transaction(db -> readCursor(db, userId, false)) != null) {
            return;
        }

        transaction(db -> {
            try (PreparedStatement q = db.prepareStatement(
                    "INSERT IGNORE INTO sync_cursors (user_id, head_seq, min_seq, epoch, backfilled, updated_at) VALUES (?,0,0,1,0,?)")) {
                q.setString(1, userId);
                q.setObject(2, now());
                q.executeUpdate();
            }

            return null;
        });
    }

    // The user's cursor, locked and backfilled when needed. Must run inside a transaction, after ensureCursorRow.
    private Cursor lockCursor(Connection db, String userId) throws SQLException, StorageException {
        Cursor cursor = readCursor(db, userId, true);

        if (cursor == null) {
            throw new StorageException(StorageErrorCode.INTERNAL, "The sync cursor of the user is missing");
        }

        if (!cursor.backfilled) {
            backfill(db, userId, cursor);
        }

        return cursor;
    }

    // A user whose data was written before sync model v3: its learner rows become records of version 1. They are
    // not changes in the feed: the position they occupy (head moves by one and becomes the floor) makes a device
    // that has never synced start from a snapshot, which is what carries them.
    private void backfill(Connection db, String userId, Cursor cursor) throws SQLException, StorageException {
        JsonNode snapshot = provider.snapshotOf(db, userId);
        int total = 0;
        LocalDateTime at = now();

        try (PreparedStatement q = db.prepareStatement(
                "INSERT IGNORE INTO sync_records (user_id, section, record_key, version, payload, deleted, updated_at) VALUES (?,?,?,1,?,0,?)")) {
            for (String section : SyncRecords.SECTIONS) {
                for (Map.Entry<String, JsonNode> record : SyncRecords.explode(section, snapshot.path(section)).entrySet()) {
                    q.setString(1, userId);
                    q.setString(2, section);
                    q.setString(3, record.getKey());
                    q.setString(4, record.getValue().toString());
                    q.setObject(5, at);
                    q.addBatch();
                    total += 1;
                }
            }

            q.executeBatch();
        }

        if (total > 0) {
            cursor.head += 1;
            cursor.min = cursor.head;
        }

        cursor.backfilled = true;
        saveCursor(db, userId, cursor);
        RuntimeLog.info("sync-backfill", "usuário " + shortId(userId) + ": " + total + " registros existentes viraram versão 1");
    }

    private static void saveCursor(Connection db, String userId, Cursor cursor) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(
                "UPDATE sync_cursors SET head_seq = ?, min_seq = ?, backfilled = ?, updated_at = ? WHERE user_id = ?")) {
            q.setLong(1, cursor.head);
            q.setLong(2, cursor.min);
            q.setBoolean(3, cursor.backfilled);
            q.setObject(4, now());
            q.setString(5, userId);
            q.executeUpdate();
        }
    }

    private static String shortId(String userId) {
        return userId.length() > 8 ? userId.substring(0, 8) : userId;
    }

    // A cursor that exists and is backfilled, without taking the lock when it already is.
    private void prepare(String userId) throws StorageException {
        ensureCursorRow(userId);

        Cursor existing = transaction(db -> readCursor(db, userId, false));

        if (!existing.backfilled) {
            transaction(db -> lockCursor(db, userId));
        }
    }

    // Reading ----------------------------------------------------------------------------------------------

    private static boolean resyncRequired(Cursor cursor, long since, Long epoch) {
        return since < cursor.min || since > cursor.head || (epoch != null && epoch != cursor.epoch);
    }

    private ObjectNode changeNode(ResultSet rows) throws SQLException {
        ObjectNode change = JSON.objectNode();
        String section = rows.getString("section");

        change.put("seq", rows.getLong("seq"));
        change.put("section", section);
        change.put("key", rows.getString("record_key"));
        change.put("kind", rows.getString("kind"));
        change.put("version", rows.getLong("version"));
        change.put("deviceId", rows.getString("device_id"));
        change.set("value", withoutGamificationFields(section,
                rows.getString("payload") == null ? JSON.nullNode() : parse(rows.getString("payload"))));

        return change;
    }

    // What came after `since`, up to `limit`, and the watermark to continue from. Reads one consistent view.
    private ObjectNode readChanges(Connection db, String userId, Cursor cursor, long since, int limit) throws SQLException {
        ArrayNode changes = JSON.arrayNode();
        long last = since;

        try (PreparedStatement q = db.prepareStatement(
                "SELECT seq, section, record_key, kind, version, device_id, payload FROM sync_changes"
                        + " WHERE user_id = ? AND section <> 'xp' AND seq > ? AND seq <= ? ORDER BY seq LIMIT ?")) {
            q.setString(1, userId);
            q.setLong(2, since);
            q.setLong(3, cursor.head);
            q.setInt(4, limit + 1);

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    if (changes.size() == limit) {
                        break;
                    }

                    changes.add(changeNode(rows));
                    last = rows.getLong("seq");
                }
            }
        }

        boolean more = changes.size() == limit && last < cursor.head && hasAfter(db, userId, last, cursor.head);
        ObjectNode out = JSON.objectNode();

        out.set("changes", changes);
        out.put("hasMore", more);
        // Where the device is after applying these: the last one delivered, or, when everything was, the head.
        out.put("watermark", more ? last : cursor.head);

        return out;
    }

    private static boolean hasAfter(Connection db, String userId, long last, long head) throws SQLException {
        try (PreparedStatement q = db.prepareStatement("SELECT 1 FROM sync_changes WHERE user_id = ? AND section <> 'xp' AND seq > ? AND seq <= ? LIMIT 1")) {
            q.setString(1, userId);
            q.setLong(2, last);
            q.setLong(3, head);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next();
            }
        }
    }

    // GET /api/sync/changes?since=N: the incremental feed.
    public ObjectNode changes(String userId, String deviceId, long since, Long epoch, int limit) throws StorageException {
        prepare(userId);

        return transaction(db -> {
            Cursor cursor = readCursor(db, userId, false);
            ObjectNode out = JSON.objectNode();

            out.put("headSeq", cursor.head);
            out.put("epoch", cursor.epoch);

            if (resyncRequired(cursor, since, epoch)) {
                out.put("resyncRequired", true);
                out.set("changes", JSON.arrayNode());
                out.put("hasMore", false);
                out.put("watermark", since);
                return out;
            }

            ObjectNode page = readChanges(db, userId, cursor, since, Math.max(1, Math.min(limit, MAX_PAGE)));

            out.put("resyncRequired", false);
            out.setAll(page);
            touchDevice(db, userId, deviceId, page.path("watermark").asLong(), null, null, null, false, page.path("changes").size() > 0, false, false, null);

            return out;
        });
    }

    // GET /api/sync/snapshot: every live record with its version, and the position they are valid at.
    public ObjectNode snapshot(String userId, String deviceId) throws StorageException {
        prepare(userId);

        return transaction(db -> {
            Cursor cursor = readCursor(db, userId, false);
            ArrayNode records = JSON.arrayNode();

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT section, record_key, version, payload FROM sync_records WHERE user_id = ? AND section <> 'xp' AND deleted = 0 ORDER BY section, record_key")) {
                q.setString(1, userId);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode record = records.addObject();

                        record.put("section", rows.getString(1));
                        record.put("key", rows.getString(2));
                        record.put("version", rows.getLong(3));
                        record.set("value", withoutGamificationFields(rows.getString(1), parse(rows.getString(4))));
                    }
                }
            }

            ObjectNode out = JSON.objectNode();

            out.put("headSeq", cursor.head);
            out.put("epoch", cursor.epoch);
            out.put("watermark", cursor.head);
            out.set("records", records);
            touchDevice(db, userId, deviceId, cursor.head, null, null, null, false, true, false, false, null);

            return out;
        });
    }

    // POST /api/sync/heartbeat: the device is alive; also how it learns that something is waiting for it.
    public ObjectNode heartbeat(String userId, String deviceId, JsonNode body) throws StorageException {
        prepare(userId);

        long watermark = body.path("watermark").isIntegralNumber() ? body.path("watermark").asLong() : -1;
        Integer queue = body.path("queueDepth").isIntegralNumber() ? body.path("queueDepth").asInt() : null;
        String state = body.path("state").isTextual() ? truncate(body.path("state").asText(), 20) : null;
        String app = body.path("appVersion").isTextual() ? truncate(body.path("appVersion").asText(), 20) : null;
        String error = body.path("lastError").isTextual() ? truncate(body.path("lastError").asText(), 190) : null;

        return transaction(db -> {
            Cursor cursor = readCursor(db, userId, false);

            touchDevice(db, userId, deviceId, watermark, queue, state, app, true, false, false, false, error);

            ObjectNode out = JSON.objectNode();

            out.put("headSeq", cursor.head);
            out.put("epoch", cursor.epoch);
            out.put("serverTime", iso(now()));
            out.put("behind", watermark >= 0 && cursor.head > watermark);
            out.put("pendingConflicts", count(db, "SELECT COUNT(*) FROM conflict_records WHERE user_id = ? AND state = 'DETECTED'", userId));
            out.set("devices", devices(db, userId));

            return out;
        });
    }

    private ArrayNode devices(Connection db, String userId) throws SQLException {
        ArrayNode list = JSON.arrayNode();

        try (PreparedStatement q = db.prepareStatement(
                "SELECT d.id, d.name, d.last_seen_at, s.last_seq_applied, s.last_active_at, s.last_heartbeat_at, s.state, s.queue_depth"
                        + " FROM devices d LEFT JOIN device_sync_state s ON s.owner_user_id = d.owner_user_id AND s.device_id = d.id"
                        + " WHERE d.owner_user_id = ? AND d.revoked_at IS NULL ORDER BY d.last_seen_at DESC")) {
            q.setString(1, userId);

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    ObjectNode device = list.addObject();

                    device.put("deviceId", rows.getString(1));
                    device.put("name", rows.getString(2));
                    device.put("lastSeenAt", iso(rows.getObject(3, LocalDateTime.class)));
                    device.put("lastSeqApplied", rows.getLong(4));
                    device.put("lastActiveAt", iso(rows.getObject(5, LocalDateTime.class)));
                    device.put("lastHeartbeatAt", iso(rows.getObject(6, LocalDateTime.class)));
                    device.put("state", rows.getString(7));
                    device.put("queueDepth", rows.getInt(8));
                }
            }
        }

        return list;
    }

    private static String truncate(String text, int max) {
        return text.length() <= max ? text : text.substring(0, max);
    }

    private static long count(Connection db, String sql, String userId) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(sql)) {
            q.setString(1, userId);

            try (ResultSet rows = q.executeQuery()) {
                rows.next();
                return rows.getLong(1);
            }
        }
    }

    // The device's row in device_sync_state, when the device is one of the user's own (a request with no device,
    // or one that names a device the user does not own, is served all the same but leaves no state).
    private void touchDevice(Connection db, String userId, String deviceId, long watermark, Integer queue, String state,
            String app, boolean heartbeat, boolean pulled, boolean pushed, boolean active, String error) throws SQLException {
        if (deviceId == null) {
            return;
        }

        try (PreparedStatement q = db.prepareStatement(
                "INSERT IGNORE INTO device_sync_state (owner_user_id, device_id) SELECT owner_user_id, id FROM devices WHERE owner_user_id = ? AND id = ?")) {
            q.setString(1, userId);
            q.setString(2, deviceId);

            if (q.executeUpdate() == 0 && !deviceRowExists(db, userId, deviceId)) {
                return;
            }
        }

        LocalDateTime at = now();

        try (PreparedStatement q = db.prepareStatement(
                "UPDATE device_sync_state SET last_seq_applied = IF(? >= 0, ?, last_seq_applied),"
                        + " last_heartbeat_at = COALESCE(?, last_heartbeat_at), last_pull_at = COALESCE(?, last_pull_at),"
                        + " last_push_at = COALESCE(?, last_push_at), last_active_at = COALESCE(?, last_active_at),"
                        + " queue_depth = COALESCE(?, queue_depth), state = COALESCE(?, state), app_version = COALESCE(?, app_version),"
                        + " last_error = ?, last_error_at = IF(? IS NULL, last_error_at, ?)"
                        + " WHERE owner_user_id = ? AND device_id = ?")) {
            q.setLong(1, watermark);
            q.setLong(2, watermark);
            q.setObject(3, heartbeat ? at : null);
            q.setObject(4, pulled ? at : null);
            q.setObject(5, pushed ? at : null);
            q.setObject(6, active ? at : null);
            q.setObject(7, queue);
            q.setString(8, state);
            q.setString(9, app);
            q.setString(10, heartbeat ? error : null);
            q.setString(11, heartbeat ? error : null);
            q.setObject(12, at);
            q.setString(13, userId);
            q.setString(14, deviceId);
            q.executeUpdate();
        }
    }

    private static boolean deviceRowExists(Connection db, String userId, String deviceId) throws SQLException {
        try (PreparedStatement q = db.prepareStatement("SELECT 1 FROM device_sync_state WHERE owner_user_id = ? AND device_id = ?")) {
            q.setString(1, userId);
            q.setString(2, deviceId);

            try (ResultSet rows = q.executeQuery()) {
                return rows.next();
            }
        }
    }

    // Writing --------------------------------------------------------------------------------------------

    private record Op(String opId, String section, String key, String kind, long baseVersion, JsonNode value) {
    }

    private static Op operation(JsonNode node) throws StorageException {
        String section = node.path("section").asText("");
        String kind = node.path("kind").asText("UPSERT");

        if (!SyncRecords.SECTIONS.contains(section)) {
            throw invalid("unknown section '" + section + "'");
        }

        if (!KINDS.contains(kind)) {
            throw invalid("kind must be UPSERT or DELETE");
        }

        if (!node.path("opId").isTextual() || node.path("opId").asText().isBlank() || node.path("opId").asText().length() > 64) {
            throw invalid("every operation needs an opId");
        }

        JsonNode base = node.path("baseVersion");
        long baseVersion = base.isIntegralNumber() ? base.asLong() : MergeRules.UNKNOWN_BASE;

        return new Op(node.path("opId").asText(), section, node.path("key").asText(""), kind, baseVersion,
                kind.equals("DELETE") ? null : withoutGamificationFields(section, node.path("value")));
    }

    private record Outcome(String status, long version, long seq, JsonNode value, Long conflictId, String error) {
    }

    // Applies a batch. strict: a record that does not validate fails the whole batch (the old section API's
    // contract); otherwise it is REJECTED on its own and the rest goes on.
    private ObjectNode applyBatch(Connection db, String userId, String deviceId, List<Op> ops, boolean strict)
            throws SQLException, StorageException {
        Cursor cursor = lockCursor(db, userId);
        List<ObjectNode> results = new ArrayList<>();
        Set<String> touched = new LinkedHashSet<>();
        long began = cursor.head;
        int conflicts = 0;
        boolean changed = false;

        for (Op op : ops) {
            Outcome outcome;

            try {
                outcome = apply(db, userId, deviceId, cursor, op, touched);
            } catch (StorageException e) {
                if (strict || e.code() != StorageErrorCode.INVALID_DATA) {
                    throw e;
                }

                outcome = new Outcome("REJECTED", 0, 0, null, null, e.getMessage());
            }

            if (outcome.status().equals("CONFLICT")) {
                conflicts += 1;
            }

            changed |= outcome.status().equals("APPLIED") || outcome.status().equals("MERGED");

            ObjectNode result = JSON.objectNode();

            result.put("opId", op.opId());
            result.put("section", op.section());
            result.put("key", op.key());
            result.put("status", outcome.status());
            result.put("version", outcome.version());

            if (outcome.seq() > 0) {
                result.put("seq", outcome.seq());
            }

            if (outcome.value() != null) {
                result.set("value", withoutGamificationFields(op.section(), outcome.value()));
            }

            if (outcome.conflictId() != null) {
                result.put("conflictId", outcome.conflictId());
            }

            if (outcome.error() != null) {
                result.put("error", outcome.error());
            }

            results.add(result);
        }

        for (String section : touched) {
            materialise(db, userId, section);
        }

        if (cursor.head != began) {
            saveCursor(db, userId, cursor);
        }

        long applied = cursor.head - began;
        ArrayNode list = JSON.arrayNode();

        results.forEach(list::add);

        ObjectNode out = JSON.objectNode();

        out.set("results", list);
        out.put("headSeq", cursor.head);
        out.put("epoch", cursor.epoch);
        out.put("applied", applied);
        out.put("conflicts", conflicts);
        out.put("changed", changed);

        if (!ops.isEmpty()) {
            RuntimeLog.info("sync-batch", "usuário " + shortId(userId) + " dispositivo " + deviceId + ": " + ops.size() + " operações, "
                    + applied + " mudanças (seq " + (began + 1) + ".." + cursor.head + "), " + conflicts + " conflitos");
        }

        return out;
    }

    private Outcome apply(Connection db, String userId, String deviceId, Cursor cursor, Op op, Set<String> touched)
            throws SQLException, StorageException {
        // Sent before? The stored outcome answers, and nothing changes.
        try (PreparedStatement q = db.prepareStatement("SELECT status, version, seq FROM sync_ops WHERE user_id = ? AND op_id = ?")) {
            q.setString(1, userId);
            q.setString(2, op.opId());

            try (ResultSet rows = q.executeQuery()) {
                if (rows.next()) {
                    // Sent before (the answer was lost): the record as it is now, so the device can tell whether its
                    // own value is what the server kept or something merged.
                    long seen = rows.getLong(2);
                    long at = rows.getLong(3);
                    JsonNode now = null;
                    long currentVersion = seen;

                    try (PreparedStatement current = db.prepareStatement(
                            "SELECT version, payload, deleted FROM sync_records WHERE user_id = ? AND section = ? AND record_key = ?")) {
                        current.setString(1, userId);
                        current.setString(2, op.section());
                        current.setString(3, op.key());

                        try (ResultSet row = current.executeQuery()) {
                            if (row.next()) {
                                currentVersion = row.getLong(1);
                                now = row.getBoolean(3) ? JSON.nullNode() : parse(row.getString(2));
                            }
                        }
                    }

                    return new Outcome("DUPLICATE", currentVersion, at, now, null, null);
                }
            }
        }

        if (op.kind().equals("UPSERT")) {
            if (op.section().equals("notes")) {
                MySqlStorageProvider.validateNote(op.value());
                MySqlStorageProvider.validateKey(op.key());
            } else {
                MySqlStorageProvider.validateRecord(op.section(), op.key(), op.value());
            }
        } else {
            MySqlStorageProvider.validateKey(op.key());
        }

        long version = 0;
        JsonNode current = null;
        boolean exists = false;
        String lastDevice = null;

        try (PreparedStatement q = db.prepareStatement(
                "SELECT version, payload, deleted, updated_by_device FROM sync_records WHERE user_id = ? AND section = ? AND record_key = ? FOR UPDATE")) {
            q.setString(1, userId);
            q.setString(2, op.section());
            q.setString(3, op.key());

            try (ResultSet rows = q.executeQuery()) {
                if (rows.next()) {
                    exists = true;
                    version = rows.getLong(1);
                    current = rows.getBoolean(3) ? null : parse(rows.getString(2));
                    lastDevice = rows.getString(4);
                }
            }
        }

        long base = op.baseVersion();
        boolean baseKnown = base >= 0;

        // A client that does not know versions (the old section API) overwriting what the same device wrote last is
        // continuing its own work, not meeting somebody else's.
        if (base == MergeRules.UNKNOWN_BASE && exists && deviceId != null && deviceId.equals(lastDevice)) {
            base = version;
        }

        MergeRules.Decision decision = MergeRules.decide(op.section(), op.key(), current, exists, version, base, op.value());
        String status;
        long newVersion = version;
        long seq = 0;
        Long conflictId = null;
        JsonNode value = decision.value();

        if (decision.manual()) {
            conflictId = recordConflict(db, userId, deviceId, op, current, version, lastDevice, decision, null);
            status = "CONFLICT";
        } else if (decision.changed()) {
            newVersion = exists ? version + 1 : 1;
            cursor.head += 1;
            seq = cursor.head;
            writeRecord(db, userId, op, newVersion, decision.value(), deviceId, exists);
            writeChange(db, userId, seq, op, newVersion, decision.value(), deviceId);
            touched.add(op.section());
            status = MergeRules.same(decision.value(), op.value()) ? "APPLIED" : "MERGED";
            refreshOpenConflict(db, userId, op, decision.value(), newVersion, deviceId);
        } else {
            status = MergeRules.same(current, op.value()) ? "NOOP" : "MERGED";
        }

        // Two devices changed the same record from the same version and the section's rule settled it: kept, with both
        // values, whether the server's value or the device's won. (A client that sent no version is not known to be
        // concurrent, so it is not recorded.)
        if (decision.conflict() && !decision.manual() && baseKnown) {
            conflictId = recordConflict(db, userId, deviceId, op, current, version, lastDevice, decision, decision.value());
        }

        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO sync_ops (user_id, op_id, status, version, seq, applied_at) VALUES (?,?,?,?,?,?)")) {
            q.setString(1, userId);
            q.setString(2, op.opId());
            q.setString(3, status);
            q.setLong(4, newVersion);
            q.setObject(5, seq > 0 ? seq : null);
            q.setObject(6, now());
            q.executeUpdate();
        }

        // What the device must adopt when its own value did not win.
        JsonNode adopt = status.equals("APPLIED") || status.equals("NOOP") ? null : (value == null ? JSON.nullNode() : value);

        return new Outcome(status, newVersion, seq, adopt, conflictId, null);
    }

    private void writeRecord(Connection db, String userId, Op op, long version, JsonNode value, String deviceId, boolean exists)
            throws SQLException {
        boolean deleted = value == null || value.isNull();

        try (PreparedStatement q = db.prepareStatement(exists
                ? "UPDATE sync_records SET version = ?, payload = ?, deleted = ?, updated_at = ?, updated_by_device = ? WHERE user_id = ? AND section = ? AND record_key = ?"
                : "INSERT INTO sync_records (version, payload, deleted, updated_at, updated_by_device, user_id, section, record_key) VALUES (?,?,?,?,?,?,?,?)")) {
            q.setLong(1, version);
            q.setString(2, deleted ? null : value.toString());
            q.setBoolean(3, deleted);
            q.setObject(4, now());
            q.setString(5, deviceId);
            q.setString(6, userId);
            q.setString(7, op.section());
            q.setString(8, op.key());
            q.executeUpdate();
        }
    }

    private void writeChange(Connection db, String userId, long seq, Op op, long version, JsonNode value, String deviceId) throws SQLException {
        boolean deleted = value == null || value.isNull();

        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO sync_changes (user_id, seq, section, record_key, kind, version, device_id, payload, created_at) VALUES (?,?,?,?,?,?,?,?,?)")) {
            q.setString(1, userId);
            q.setLong(2, seq);
            q.setString(3, op.section());
            q.setString(4, op.key());
            q.setString(5, deleted ? "DELETE" : "UPSERT");
            q.setLong(6, version);
            q.setString(7, deviceId);
            q.setString(8, deleted ? null : value.toString());
            q.setObject(9, now());
            q.executeUpdate();
        }
    }

    // The learner tables, rewritten from the live records of a section (the same transaction).
    private void materialise(Connection db, String userId, String section) throws SQLException, StorageException {
        Map<String, JsonNode> live = new TreeMap<>();

        try (PreparedStatement q = db.prepareStatement(
                "SELECT record_key, payload FROM sync_records WHERE user_id = ? AND section = ? AND deleted = 0")) {
            q.setString(1, userId);
            q.setString(2, section);

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    live.put(rows.getString(1), parse(rows.getString(2)));
                }
            }
        }

        provider.materialise(db, userId, section, SyncRecords.assemble(section, live));
    }

    // Conflicts -----------------------------------------------------------------------------------------------

    // One open conflict per record: a second one for the same record updates the first (no duplicates).
    private long recordConflict(Connection db, String userId, String deviceId, Op op, JsonNode serverValue, long serverVersion,
            String remoteDevice, MergeRules.Decision decision, JsonNode resolved) throws SQLException {
        boolean manual = decision.manual();

        if (manual) {
            try (PreparedStatement q = db.prepareStatement(
                    "SELECT id FROM conflict_records WHERE user_id = ? AND section = ? AND record_key = ? AND state = 'DETECTED' LIMIT 1 FOR UPDATE")) {
                q.setString(1, userId);
                q.setString(2, op.section());
                q.setString(3, op.key());

                try (ResultSet rows = q.executeQuery()) {
                    if (rows.next()) {
                        long id = rows.getLong(1);

                        try (PreparedStatement update = db.prepareStatement(
                                "UPDATE conflict_records SET device_id = ?, local_value = ?, remote_value = ?, base_version = ?, server_version = ?, remote_device_id = ? WHERE id = ? AND user_id = ?")) {
                            update.setString(1, deviceId);
                            update.setString(2, json(op.value()));
                            update.setString(3, json(serverValue));
                            update.setLong(4, op.baseVersion());
                            update.setLong(5, serverVersion);
                            update.setString(6, remoteDevice);
                            update.setLong(7, id);
                            update.setString(8, userId);
                            update.executeUpdate();
                        }

                        return id;
                    }
                }
            }
        }

        try (PreparedStatement q = db.prepareStatement(
                "INSERT INTO conflict_records (user_id, device_id, state, created_at, section, record_key, rule, base_version, server_version,"
                        + " remote_device_id, local_value, remote_value, resolved_value, resolution, resolved_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                Statement.RETURN_GENERATED_KEYS)) {
            LocalDateTime at = now();

            q.setString(1, userId);
            q.setString(2, deviceId);
            q.setString(3, manual ? "DETECTED" : "RESOLVED");
            q.setObject(4, at);
            q.setString(5, op.section());
            q.setString(6, op.key());
            q.setString(7, decision.rule().name());
            q.setLong(8, op.baseVersion());
            q.setLong(9, serverVersion);
            q.setString(10, remoteDevice);
            q.setString(11, json(op.value()));
            q.setString(12, json(serverValue));
            q.setString(13, manual ? null : json(resolved));
            q.setString(14, manual ? null : "AUTO");
            q.setObject(15, manual ? null : at);
            q.executeUpdate();

            try (ResultSet keys = q.getGeneratedKeys()) {
                keys.next();
                return keys.getLong(1);
            }
        }
    }

    // The record changed while a conflict about it waits for the person: the conflict follows the server's text, so
    // deciding on it later can never bring back an older text over a newer one.
    private void refreshOpenConflict(Connection db, String userId, Op op, JsonNode value, long version, String deviceId) throws SQLException {
        if (!op.section().equals("notes")) {
            return;
        }

        try (PreparedStatement q = db.prepareStatement(
                "UPDATE conflict_records SET remote_value = ?, server_version = ?, remote_device_id = ? WHERE user_id = ? AND section = ? AND record_key = ? AND state = 'DETECTED'")) {
            q.setString(1, json(value));
            q.setLong(2, version);
            q.setString(3, deviceId);
            q.setString(4, userId);
            q.setString(5, op.section());
            q.setString(6, op.key());
            q.executeUpdate();
        }
    }

    private static String json(JsonNode value) {
        return value == null || value.isNull() ? null : value.toString();
    }

    public ObjectNode conflicts(String userId, String state) throws StorageException {
        return transaction(db -> {
            ArrayNode list = JSON.arrayNode();

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT id, section, record_key, rule, state, created_at, device_id, remote_device_id, base_version, server_version,"
                            + " local_value, remote_value, resolved_value, resolution, resolved_at FROM conflict_records"
                                    + " WHERE user_id = ? AND section IS NOT NULL AND section <> 'xp'" + (state == null ? "" : " AND state = ?") + " ORDER BY id DESC LIMIT 200")) {
                q.setString(1, userId);

                if (state != null) {
                    q.setString(2, state);
                }

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode item = list.addObject();

                        item.put("id", rows.getLong(1));
                        item.put("section", rows.getString(2));
                        item.put("key", rows.getString(3));
                        item.put("rule", rows.getString(4));
                        item.put("state", rows.getString(5));
                        item.put("createdAt", iso(rows.getObject(6, LocalDateTime.class)));
                        item.put("deviceId", rows.getString(7));
                        item.put("remoteDeviceId", rows.getString(8));
                        item.put("baseVersion", rows.getLong(9));
                        item.put("serverVersion", rows.getLong(10));
                        item.set("localValue", orNull(withoutGamificationFields(rows.getString(2), parse(rows.getString(11)))));
                        item.set("remoteValue", orNull(withoutGamificationFields(rows.getString(2), parse(rows.getString(12)))));
                        item.set("resolvedValue", orNull(withoutGamificationFields(rows.getString(2), parse(rows.getString(13)))));
                        item.put("resolution", rows.getString(14));
                        item.put("resolvedAt", iso(rows.getObject(15, LocalDateTime.class)));
                    }
                }
            }

            ObjectNode out = JSON.objectNode();

            out.set("conflicts", list);

            return out;
        });
    }

    private static JsonNode orNull(JsonNode node) {
        return node == null ? JSON.nullNode() : node;
    }

    // Settling a conflict that waits for the person: keep the device's text, the server's, or a new one. The
    // answer is a normal change (so every device receives it), based on the current version.
    public ObjectNode resolve(String userId, String deviceId, long id, String choice, JsonNode custom) throws StorageException {
        if (!List.of("local", "remote", "custom").contains(choice)) {
            throw invalid("choice must be local, remote or custom");
        }

        // A merged text is the person's own writing: it must exist (an empty answer would erase the note).
        if (choice.equals("custom") && (custom == null || !custom.isTextual() || custom.asText().isBlank())) {
            throw invalid("a custom resolution needs the merged text");
        }

        if (choice.equals("custom") && custom.asText().length() > 500_000) {
            throw new StorageException(StorageErrorCode.PAYLOAD_TOO_LARGE, "The merged text is too large");
        }

        ensureCursorRow(userId);

        return transaction(db -> {
            Cursor lock = lockCursor(db, userId);
            String section = null;
            String key = null;
            JsonNode localValue = null;
            JsonNode remoteValue = null;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT section, record_key, local_value, remote_value FROM conflict_records WHERE id = ? AND user_id = ? AND state = 'DETECTED' FOR UPDATE")) {
                q.setLong(1, id);
                q.setString(2, userId);

                try (ResultSet rows = q.executeQuery()) {
                    if (!rows.next()) {
                        throw new StorageException(StorageErrorCode.NOT_FOUND, "There is no open conflict " + id);
                    }

                    section = rows.getString(1);
                    key = rows.getString(2);
                    localValue = parse(rows.getString(3));
                    remoteValue = parse(rows.getString(4));
                }
            }

            JsonNode chosen = choice.equals("local") ? localValue : choice.equals("remote") ? remoteValue : custom;
            chosen = withoutGamificationFields(section, chosen);
            long version = 0;
            boolean exists = false;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT version FROM sync_records WHERE user_id = ? AND section = ? AND record_key = ?")) {
                q.setString(1, userId);
                q.setString(2, section);
                q.setString(3, key);

                try (ResultSet rows = q.executeQuery()) {
                    if (rows.next()) {
                        exists = true;
                        version = rows.getLong(1);
                    }
                }
            }

            Op op = new Op("resolve-" + id, section, key, chosen == null || chosen.isNull() ? "DELETE" : "UPSERT", exists ? version : 0,
                    chosen == null || chosen.isNull() ? null : chosen);
            Set<String> touched = new LinkedHashSet<>();
            Outcome outcome = apply(db, userId, deviceId, lock, op, touched);

            for (String touchedSection : touched) {
                materialise(db, userId, touchedSection);
            }

            saveCursor(db, userId, lock);

            try (PreparedStatement q = db.prepareStatement(
                    "UPDATE conflict_records SET state = 'RESOLVED', resolution = ?, resolved_value = ?, resolved_at = ? WHERE id = ? AND user_id = ?")) {
                q.setString(1, choice);
                q.setString(2, json(chosen));
                q.setObject(3, now());
                q.setLong(4, id);
                q.setString(5, userId);
                q.executeUpdate();
            }

            ObjectNode out = JSON.objectNode();

            out.put("conflictId", id);
            out.put("section", section);
            out.put("key", key);
            out.put("status", outcome.status());
            out.put("version", outcome.version());
            // What the record is now: the device that resolved it adopts it at once, without waiting for the feed.
            out.set("value", chosen == null ? JSON.nullNode() : chosen);
            out.put("headSeq", lock.head);
            RuntimeLog.info("sync-conflict-resolved", "usuário " + shortId(userId) + ": conflito " + id + " (" + section + "/" + key + ") resolvido: " + choice);

            return out;
        });
    }

    // The two ways in ------------------------------------------------------------------------------------------

    // POST /api/sync/push: {since, epoch, queueDepth, state, ops:[...]} -> the outcome of every operation, and what
    // the device was missing (so a push is a pull too: one round trip).
    public ObjectNode push(String userId, String deviceId, JsonNode body) throws StorageException {
        JsonNode list = body.path("ops");

        if (!list.isArray()) {
            throw invalid("'ops' must be a list");
        }

        if (list.size() > MAX_OPERATIONS) {
            throw new StorageException(StorageErrorCode.PAYLOAD_TOO_LARGE, "At most " + MAX_OPERATIONS + " operations per push");
        }

        List<Op> ops = new ArrayList<>();

        for (JsonNode node : list) {
            ops.add(operation(node));
        }

        long since = body.path("since").isIntegralNumber() ? body.path("since").asLong() : -1;
        Long epoch = body.path("epoch").isIntegralNumber() ? body.path("epoch").asLong() : null;
        Integer queue = body.path("queueDepth").isIntegralNumber() ? body.path("queueDepth").asInt() : null;
        String state = body.path("state").isTextual() ? truncate(body.path("state").asText(), 20) : null;

        ensureCursorRow(userId);

        return transaction(db -> {
            ObjectNode out = applyBatch(db, userId, deviceId, ops, false);
            Cursor cursor = readCursor(db, userId, false);
            boolean resync = since >= 0 && resyncRequired(cursor, since, epoch);

            out.put("resyncRequired", resync);

            if (since >= 0 && !resync) {
                out.setAll(readChanges(db, userId, cursor, since, MAX_PAGE));
            } else {
                out.set("changes", JSON.arrayNode());
                out.put("hasMore", false);
                out.put("watermark", since);
            }

            touchDevice(db, userId, deviceId, out.path("watermark").asLong(-1) >= 0 && !resync ? out.path("watermark").asLong() : -1,
                    queue, state, null, false, out.path("changes").size() > 0, !ops.isEmpty(), out.path("changed").asBoolean(), null);

            return out;
        });
    }

    // The old whole-section API, kept working on top of the records: a save never erases what it does not mention
    // (that is what made two stale devices lose each other's work) unless it is an administrator's explicit
    // restore (replace), which makes the section exactly what was sent. The learner tables are rewritten from the
    // records, so both APIs always see the same data.
    public void legacyPut(String userId, String deviceId, String name, JsonNode body, boolean replace)
            throws StorageException {
        if (body == null || !body.isObject()) {
            throw invalid("the body must be an object");
        }

        boolean whole = name.equals("snapshot");

        if (whole) {
            for (String required : List.of("progress", "reviews", "practice", "timeline")) {
                if (!body.has(required)) {
                    throw invalid("the snapshot has no '" + required + "' section");
                }
            }
        }

        ensureCursorRow(userId);

        transaction(db -> {
            Cursor cursor = lockCursor(db, userId);
            List<Op> ops = new ArrayList<>();
            int sequence = 0;

            for (String section : whole ? SyncRecords.SECTIONS : List.of(name)) {
                JsonNode data = whole ? body.path(section) : body;

                if (whole && !body.has(section)) {
                    continue;
                }

                Map<String, JsonNode> incoming = SyncRecords.explode(section, data);

                for (Map.Entry<String, JsonNode> record : incoming.entrySet()) {
                    ops.add(new Op("legacy-" + System.nanoTime() + "-" + sequence++, section, record.getKey(), "UPSERT",
                            replace ? MergeRules.REPLACE : MergeRules.UNKNOWN_BASE,
                            withoutGamificationFields(section, record.getValue())));
                }

                if (replace) {
                    for (String existing : liveKeys(db, userId, section)) {
                        if (!incoming.containsKey(existing)) {
                            ops.add(new Op("legacy-" + System.nanoTime() + "-" + sequence++, section, existing, "DELETE", MergeRules.REPLACE, null));
                        }
                    }
                }
            }

            applyBatch(db, userId, deviceId, ops, true);
            touchDevice(db, userId, deviceId, -1, null, null, null, false, false, !ops.isEmpty(), !ops.isEmpty(), null);

            return cursor.head;
        });
    }

    private static List<String> liveKeys(Connection db, String userId, String section) throws SQLException {
        List<String> keys = new ArrayList<>();

        try (PreparedStatement q = db.prepareStatement("SELECT record_key FROM sync_records WHERE user_id = ? AND section = ? AND deleted = 0")) {
            q.setString(1, userId);
            q.setString(2, section);

            try (ResultSet rows = q.executeQuery()) {
                while (rows.next()) {
                    keys.add(rows.getString(1));
                }
            }
        }

        return keys;
    }

    // GET /api/sync/diagnostics: the state of this user's synchronization, for the person (and for support).
    public ObjectNode diagnostics(String userId, String deviceId) throws StorageException {
        prepare(userId);

        return transaction(db -> {
            Cursor cursor = readCursor(db, userId, false);
            ObjectNode out = JSON.objectNode();

            out.put("currentDeviceId", deviceId);
            out.put("headSeq", cursor.head);
            out.put("minSeq", cursor.min);
            out.put("epoch", cursor.epoch);
            out.put("serverTime", iso(now()));
            out.put("records", count(db, "SELECT COUNT(*) FROM sync_records WHERE user_id = ? AND deleted = 0", userId));
            out.put("changes", count(db, "SELECT COUNT(*) FROM sync_changes WHERE user_id = ?", userId));
            out.put("openConflicts", count(db, "SELECT COUNT(*) FROM conflict_records WHERE user_id = ? AND state = 'DETECTED'", userId));
            out.put("resolvedConflicts", count(db, "SELECT COUNT(*) FROM conflict_records WHERE user_id = ? AND state = 'RESOLVED' AND section IS NOT NULL", userId));

            ArrayNode devices = JSON.arrayNode();
            LocalDateTime currentHeartbeat = null;

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT d.id, d.name, d.last_seen_at, s.last_seq_applied, s.last_active_at, s.last_heartbeat_at, s.last_pull_at,"
                            + " s.last_push_at, s.state, s.queue_depth, s.app_version, s.last_error, s.last_error_at"
                            + " FROM devices d LEFT JOIN device_sync_state s ON s.owner_user_id = d.owner_user_id AND s.device_id = d.id"
                            + " WHERE d.owner_user_id = ? AND d.revoked_at IS NULL ORDER BY d.last_seen_at DESC")) {
                q.setString(1, userId);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode device = devices.addObject();
                        long applied = rows.getLong(4);

                        device.put("deviceId", rows.getString(1));
                        device.put("name", rows.getString(2));
                        device.put("current", rows.getString(1).equals(deviceId));
                        device.put("lastSeenAt", iso(rows.getObject(3, LocalDateTime.class)));
                        device.put("watermark", applied);
                        device.put("lag", Math.max(0, cursor.head - applied));
                        device.put("lastActiveAt", iso(rows.getObject(5, LocalDateTime.class)));
                        device.put("lastHeartbeatAt", iso(rows.getObject(6, LocalDateTime.class)));
                        device.put("lastPullAt", iso(rows.getObject(7, LocalDateTime.class)));
                        device.put("lastPushAt", iso(rows.getObject(8, LocalDateTime.class)));
                        device.put("state", rows.getString(9));
                        device.put("queueDepth", rows.getInt(10));
                        device.put("appVersion", rows.getString(11));
                        device.put("lastError", rows.getString(12));
                        device.put("lastErrorAt", iso(rows.getObject(13, LocalDateTime.class)));

                        if (rows.getString(1).equals(deviceId)) {
                            currentHeartbeat = rows.getObject(6, LocalDateTime.class);
                        }
                    }
                }
            }

            out.put("devicesCount", devices.size());
            out.put("lastHeartbeatAt", iso(currentHeartbeat));
            out.set("devices", devices);

            return out;
        });
    }

    // GET /api/sync/history: what happened, newest first: the bridge's trail of pushes and pulls, and the conflicts
    // (when they were detected and how they were settled). Only this user's.
    public ObjectNode history(String userId, String deviceFilter, int limit) throws StorageException {
        int max = Math.max(1, Math.min(limit, 200));

        return transaction(db -> {
            List<ObjectNode> items = new ArrayList<>();

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT created_at, device_id, operation, section, status, records, detail FROM sync_events"
                            + " WHERE user_id = ?" + (deviceFilter == null ? "" : " AND device_id = ?") + " ORDER BY id DESC LIMIT ?")) {
                int index = 1;

                q.setString(index++, userId);

                if (deviceFilter != null) {
                    q.setString(index++, deviceFilter);
                }

                q.setInt(index, max);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode item = JSON.objectNode();

                        item.put("at", iso(rows.getObject(1, LocalDateTime.class)));
                        item.put("kind", "sync");
                        item.put("deviceId", rows.getString(2));
                        item.put("operation", rows.getString(3));
                        item.put("section", rows.getString(4));
                        item.put("status", rows.getString(5));
                        item.put("records", rows.getInt(6));
                        item.put("detail", rows.getString(7));
                        items.add(item);
                    }
                }
            }

            try (PreparedStatement q = db.prepareStatement(
                    "SELECT id, created_at, device_id, remote_device_id, section, record_key, rule, state, resolution, resolved_at FROM conflict_records"
                            + " WHERE user_id = ? AND section IS NOT NULL" + (deviceFilter == null ? "" : " AND (device_id = ? OR remote_device_id = ?)")
                            + " ORDER BY id DESC LIMIT ?")) {
                int index = 1;

                q.setString(index++, userId);

                if (deviceFilter != null) {
                    q.setString(index++, deviceFilter);
                    q.setString(index++, deviceFilter);
                }

                q.setInt(index, max);

                try (ResultSet rows = q.executeQuery()) {
                    while (rows.next()) {
                        ObjectNode base = JSON.objectNode();

                        base.put("conflictId", rows.getLong(1));
                        base.put("deviceId", rows.getString(3));
                        base.put("remoteDeviceId", rows.getString(4));
                        base.put("section", rows.getString(5));
                        base.put("key", rows.getString(6));
                        base.put("rule", rows.getString(7));

                        ObjectNode detected = base.deepCopy();

                        detected.put("at", iso(rows.getObject(2, LocalDateTime.class)));
                        detected.put("kind", "conflict-detected");
                        items.add(detected);

                        if (rows.getObject(10) != null) {
                            ObjectNode resolved = base.deepCopy();

                            resolved.put("at", iso(rows.getObject(10, LocalDateTime.class)));
                            resolved.put("kind", "conflict-resolved");
                            resolved.put("resolution", rows.getString(9));
                            items.add(resolved);
                        }
                    }
                }
            }

            items.sort((a, b) -> b.path("at").asText().compareTo(a.path("at").asText()));

            ArrayNode list = JSON.arrayNode();

            items.stream().limit(max).forEach(list::add);

            ObjectNode out = JSON.objectNode();

            out.set("history", list);

            return out;
        });
    }

    // Numbers for the platform health and the diagnostics.
    public Map<String, Object> statistics() {
        Map<String, Object> out = new LinkedHashMap<>();

        try {
            transaction(db -> {
                try (Statement q = db.createStatement(); ResultSet rows = q.executeQuery(
                        "SELECT (SELECT COUNT(*) FROM sync_changes), (SELECT COUNT(*) FROM conflict_records WHERE state = 'DETECTED'),"
                                + " (SELECT COALESCE(MAX(c.head_seq - s.last_seq_applied), 0) FROM sync_cursors c JOIN device_sync_state s ON s.owner_user_id = c.user_id)")) {
                    rows.next();
                    out.put("changes", rows.getLong(1));
                    out.put("openConflicts", rows.getLong(2));
                    out.put("maxLag", rows.getLong(3));
                }

                return null;
            });
        } catch (StorageException e) {
            out.put("error", e.code().name());
        }

        return out;
    }
}
