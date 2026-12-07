-- DevLife persistence schema (MySQL 8+, utf8mb4).
--
-- Only what the learner produces is stored here. Everything the app can
-- regenerate (concepts, content, resources, areas, graph, videos, course
-- metadata) stays as JSON files and has no table: concept_id and exercise_id
-- are therefore plain keys into those files, not foreign keys.
--
-- This is the shape of a NEW database. A database from an earlier sprint keeps its
-- tables (CREATE TABLE IF NOT EXISTS leaves them alone) and is brought to this shape,
-- without losing a row, by com.devlife.persistence.OwnershipMigration, which runs
-- right after this script. Installed by `npm run devlife:migrate` (or
-- `mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner
-- -Dexec.args=--init-schema`); every statement is idempotent.
--
-- All DATETIME(3) columns hold UTC.
--
-- Ownership (Sprint 22): every learner row belongs to one user (user_id), every device
-- to one user (owner_user_id), every session to one user and one of that user's
-- devices. The user comes first in every key, so the lookup "everything of this user"
-- is always an index range.

-- Accounts (Sprint 21). Passwords are only ever stored as a BCrypt hash.
-- The collation is case-insensitive, so the unique keys treat Gustavo and gustavo as one.
-- bootstrap_slot is 1 for the bootstrap administrator and NULL for everyone else:
-- the unique key lets the database itself refuse a second bootstrap administrator.
CREATE TABLE IF NOT EXISTS users (
    id             CHAR(36)     NOT NULL,
    first_name     VARCHAR(80)  NOT NULL,
    last_name      VARCHAR(120) NOT NULL,
    username       VARCHAR(32)  NOT NULL,
    phone          VARCHAR(30)  NOT NULL DEFAULT '',
    email          VARCHAR(190) NOT NULL,
    password_hash  VARCHAR(100) NOT NULL,
    role           VARCHAR(10)  NOT NULL,
    status         VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE',
    bootstrap_slot TINYINT      NULL,
    created_by     CHAR(36)     NULL,
    created_at     DATETIME(3)  NOT NULL,
    updated_at     DATETIME(3)  NOT NULL,
    last_login_at  DATETIME(3)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_bootstrap (bootstrap_slot),
    KEY ix_users_role_status (role, status),
    CONSTRAINT chk_users_role CHECK (role IN ('ADMIN', 'MANAGER', 'MODERATOR', 'STUDENT')),
    CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE', 'DISABLED'))
) ENGINE = InnoDB;

-- The device registry (Sprint 22): a browser installation, as one user's device. The
-- same browser used by two people is two devices, one per owner, so a session can only
-- ever be bound to a device its own user owns. revoked_at is the place for the future
-- revocation (not enforced yet); nothing here transfers a device between users.
CREATE TABLE IF NOT EXISTS devices (
    owner_user_id  CHAR(36)     NOT NULL,
    id             VARCHAR(64)  NOT NULL,
    name           VARCHAR(80)  NOT NULL DEFAULT '',
    user_agent     VARCHAR(255) NULL,
    first_seen_at  DATETIME(3)  NOT NULL,
    last_seen_at   DATETIME(3)  NOT NULL,
    revoked_at     DATETIME(3)  NULL,
    PRIMARY KEY (owner_user_id, id),
    KEY ix_devices_last_seen (last_seen_at),
    CONSTRAINT fk_devices_owner FOREIGN KEY (owner_user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- One row per signed-in browser. The token itself is never stored: only its SHA-256.
-- (user_id, device_id) is the session's owner and the device it was opened from, which
-- must be that owner's own (the foreign key). device_id is NULL for a client that sent none.
CREATE TABLE IF NOT EXISTS auth_sessions (
    id            CHAR(36)     NOT NULL,
    token_hash    CHAR(64)     NOT NULL,
    user_id       CHAR(36)     NOT NULL,
    device_id     VARCHAR(64)  NULL,
    user_agent    VARCHAR(255) NULL,
    remember      TINYINT(1)   NOT NULL DEFAULT 0,
    created_at    DATETIME(3)  NOT NULL,
    last_seen_at  DATETIME(3)  NOT NULL,
    expires_at    DATETIME(3)  NOT NULL,
    revoked_at    DATETIME(3)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sessions_token (token_hash),
    KEY ix_sessions_user (user_id),
    KEY ix_sessions_device (device_id),
    KEY ix_sessions_owner_device (user_id, device_id),
    KEY ix_sessions_expires (expires_at),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_sessions_device FOREIGN KEY (user_id, device_id) REFERENCES devices (owner_user_id, id)
) ENGINE = InnoDB;

-- The learner's data, one set per user.
CREATE TABLE IF NOT EXISTS progress (
    user_id           CHAR(36)     NOT NULL,
    concept_id        VARCHAR(190) NOT NULL,
    current_seconds   DOUBLE       NOT NULL DEFAULT 0,
    duration_seconds  DOUBLE       NOT NULL DEFAULT 0,
    watched_percent   DOUBLE       NOT NULL DEFAULT 0,
    status            VARCHAR(20)  NOT NULL,
    is_last_played    TINYINT(1)   NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, concept_id),
    CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_progress_status
        CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'REVIEW_NEEDED'))
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS timeline_events (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      CHAR(36)     NOT NULL,
    concept_id   VARCHAR(190) NOT NULL,
    event_type   VARCHAR(20)  NOT NULL,
    occurred_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_timeline_user_concept_event (user_id, concept_id, event_type),
    KEY ix_timeline_user_occurred (user_id, occurred_at),
    CONSTRAINT fk_timeline_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_timeline_event_type
        CHECK (event_type IN ('lesson_started', 'lesson_completed'))
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS exercise_attempts (
    user_id          CHAR(36)     NOT NULL,
    exercise_id      VARCHAR(190) NOT NULL,
    concept_id       VARCHAR(190) NULL,
    correct          TINYINT(1)   NOT NULL,
    attempts         INT          NOT NULL,
    score            DOUBLE       NOT NULL DEFAULT 0,
    last_answer      TEXT         NOT NULL,
    last_attempt_at  DATETIME(3)  NOT NULL,
    fingerprint      TEXT         NULL,
    PRIMARY KEY (user_id, exercise_id),
    KEY ix_attempts_user_concept (user_id, concept_id),
    CONSTRAINT fk_attempts_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS review_schedule (
    user_id              CHAR(36)     NOT NULL,
    concept_id           VARCHAR(190) NOT NULL,
    last_reviewed_at     DATETIME(3)  NULL,
    last_interaction_at  DATETIME(3)  NULL,
    review_count         INT          NOT NULL DEFAULT 0,
    successful_reviews   INT          NOT NULL DEFAULT 0,
    failed_reviews       INT          NOT NULL DEFAULT 0,
    review_score         DOUBLE       NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, concept_id),
    CONSTRAINT fk_schedule_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS review_history (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      CHAR(36)     NOT NULL,
    concept_id   VARCHAR(190) NOT NULL,
    reviewed_at  DATETIME(3)  NOT NULL,
    outcome      VARCHAR(10)  NOT NULL,
    correct      INT          NOT NULL,
    total        INT          NOT NULL,
    score_before DOUBLE       NOT NULL,
    score_after  DOUBLE       NOT NULL,
    PRIMARY KEY (id),
    KEY ix_review_history_user_concept (user_id, concept_id, reviewed_at),
    CONSTRAINT fk_review_history_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_review_history_schedule FOREIGN KEY (user_id, concept_id)
        REFERENCES review_schedule (user_id, concept_id) ON DELETE CASCADE,
    CONSTRAINT chk_review_outcome CHECK (outcome IN ('passed', 'failed'))
) ENGINE = InnoDB;

-- A snapshot of the mastery model. Mastery is derived from progress, practice
-- and review, so the app recomputes it; this table keeps what it was.
CREATE TABLE IF NOT EXISTS mastery (
    user_id             CHAR(36)     NOT NULL,
    concept_id          VARCHAR(190) NOT NULL,
    percentage          INT          NOT NULL,
    status              VARCHAR(20)  NOT NULL,
    video_completed     TINYINT(1)   NOT NULL,
    practice_correct    INT          NOT NULL,
    practice_total      INT          NOT NULL,
    review_passed       INT          NOT NULL,
    review_total        INT          NOT NULL,
    xp_earned           INT          NOT NULL,
    xp_available        INT          NOT NULL,
    snapshot_at         DATETIME(3)  NOT NULL,
    PRIMARY KEY (user_id, concept_id),
    CONSTRAINT fk_mastery_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS xp_history (
    user_id      CHAR(36)     NOT NULL,
    exercise_id  VARCHAR(190) NOT NULL,
    points       DOUBLE       NOT NULL,
    fingerprint  TEXT         NULL,
    awarded_at   DATETIME(3)  NULL,
    PRIMARY KEY (user_id, exercise_id),
    KEY ix_xp_user_awarded (user_id, awarded_at),
    CONSTRAINT fk_xp_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- Personal notes are written by the learner and cannot be regenerated.
CREATE TABLE IF NOT EXISTS notes (
    user_id     CHAR(36)     NOT NULL,
    concept_id  VARCHAR(190) NOT NULL,
    content     MEDIUMTEXT   NOT NULL,
    PRIMARY KEY (user_id, concept_id),
    CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- Every synchronization the bridge sees, with who, where and under which session
-- (Sprint 22). device_id and session_id are plain values, not foreign keys: the trail
-- must outlive the session and the device it describes.
CREATE TABLE IF NOT EXISTS sync_events (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    user_id     CHAR(36)     NOT NULL,
    device_id   VARCHAR(64)  NULL,
    session_id  CHAR(36)     NULL,
    operation   VARCHAR(10)  NOT NULL,
    section     VARCHAR(20)  NOT NULL,
    status      VARCHAR(10)  NOT NULL,
    records     INT          NOT NULL DEFAULT 0,
    detail      VARCHAR(190) NULL,
    created_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    KEY ix_sync_events_user_time (user_id, created_at),
    KEY ix_sync_events_device (device_id),
    CONSTRAINT fk_sync_events_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- Conflicts between two devices of one user (Sprint 22 foundation, written since Sprint 24).
-- A conflict exists only when two devices changed the SAME logical record (section + record_key)
-- from the same base version. DETECTED = waiting for the person (notes); RESOLVED = settled, by
-- the section's rule (resolution = AUTO) or by the person. Both values are kept, so nothing is lost.
CREATE TABLE IF NOT EXISTS conflict_records (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    user_id          CHAR(36)     NOT NULL,
    device_id        VARCHAR(64)  NULL,
    state            VARCHAR(20)  NOT NULL DEFAULT 'DETECTED',
    created_at       DATETIME(3)  NOT NULL,
    section          VARCHAR(20)  NULL,
    record_key       VARCHAR(190) NULL,
    rule             VARCHAR(30)  NULL,
    base_version     BIGINT       NULL,
    server_version   BIGINT       NULL,
    remote_device_id VARCHAR(64)  NULL,
    local_value      JSON         NULL,
    remote_value     JSON         NULL,
    resolved_value   JSON         NULL,
    resolution       VARCHAR(20)  NULL,
    resolved_at      DATETIME(3)  NULL,
    PRIMARY KEY (id),
    KEY ix_conflicts_user_state (user_id, state),
    KEY ix_conflicts_record (user_id, section, record_key),
    CONSTRAINT fk_conflicts_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_conflicts_state CHECK (state IN ('DETECTED', 'RESOLVED', 'DISMISSED'))
) ENGINE = InnoDB;

-- Sync model v3 (Sprint 24). The versioned state of every logical record of the learner's data
-- (progress of a lesson, a note, the review of a concept...), the feed of changes and the cursor of
-- each user. The learner tables above stay as the readable copy of this state (the backup API reads them).
--
-- sync_cursors: one row per user. head_seq is the last sequence number handed out; it is only changed
--   while the row is locked, so numbers are gapless and a reader can never miss a lower one. epoch changes
--   when a user's state is rebuilt; a device with another epoch must start from a snapshot.
CREATE TABLE IF NOT EXISTS sync_cursors (
    user_id     CHAR(36)    NOT NULL,
    head_seq    BIGINT      NOT NULL DEFAULT 0,
    min_seq     BIGINT      NOT NULL DEFAULT 0,
    epoch       INT         NOT NULL DEFAULT 1,
    backfilled  TINYINT(1)  NOT NULL DEFAULT 0,
    updated_at  DATETIME(3) NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_sync_cursors_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- sync_records: the current, versioned value of a logical record. A deleted record keeps its row
--   (a tombstone: deleted = 1) so a device that was offline learns about the deletion.
CREATE TABLE IF NOT EXISTS sync_records (
    user_id            CHAR(36)     NOT NULL,
    section            VARCHAR(20)  NOT NULL,
    record_key         VARCHAR(190) NOT NULL,
    version            BIGINT       NOT NULL,
    payload            JSON         NULL,
    deleted            TINYINT(1)   NOT NULL DEFAULT 0,
    updated_at         DATETIME(3)  NOT NULL,
    updated_by_device  VARCHAR(64)  NULL,
    PRIMARY KEY (user_id, section, record_key),
    CONSTRAINT fk_sync_records_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- sync_changes: the feed. Every accepted change of a record, in order. A device asks for "everything after
--   seq N" (its watermark). device_id is a plain value, not a foreign key: the history outlives a device.
CREATE TABLE IF NOT EXISTS sync_changes (
    user_id     CHAR(36)     NOT NULL,
    seq         BIGINT       NOT NULL,
    section     VARCHAR(20)  NOT NULL,
    record_key  VARCHAR(190) NOT NULL,
    kind        VARCHAR(10)  NOT NULL,
    version     BIGINT       NOT NULL,
    device_id   VARCHAR(64)  NULL,
    payload     JSON         NULL,
    created_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (user_id, seq),
    KEY ix_sync_changes_record (user_id, section, record_key),
    CONSTRAINT fk_sync_changes_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_sync_changes_kind CHECK (kind IN ('UPSERT', 'DELETE'))
) ENGINE = InnoDB;

-- sync_ops: every operation a device sent, by its id, so sending the same batch again (a retry after a lost
--   answer) changes nothing: the stored outcome is returned instead.
CREATE TABLE IF NOT EXISTS sync_ops (
    user_id     CHAR(36)     NOT NULL,
    op_id       VARCHAR(64)  NOT NULL,
    status      VARCHAR(10)  NOT NULL,
    version     BIGINT       NULL,
    seq         BIGINT       NULL,
    applied_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (user_id, op_id),
    KEY ix_sync_ops_applied (applied_at),
    CONSTRAINT fk_sync_ops_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE = InnoDB;

-- device_sync_state: what the bridge knows about each device's synchronization. The foreign key is the
--   same composite one the sessions use, so the row can only belong to the device's own owner.
CREATE TABLE IF NOT EXISTS device_sync_state (
    owner_user_id      CHAR(36)     NOT NULL,
    device_id          VARCHAR(64)  NOT NULL,
    last_seq_applied   BIGINT       NOT NULL DEFAULT 0,
    last_heartbeat_at  DATETIME(3)  NULL,
    last_pull_at       DATETIME(3)  NULL,
    last_push_at       DATETIME(3)  NULL,
    last_active_at     DATETIME(3)  NULL,
    queue_depth        INT          NOT NULL DEFAULT 0,
    state              VARCHAR(20)  NULL,
    app_version        VARCHAR(20)  NULL,
    last_error         VARCHAR(190) NULL,
    last_error_at      DATETIME(3)  NULL,
    PRIMARY KEY (owner_user_id, device_id),
    CONSTRAINT fk_device_sync_owner_device FOREIGN KEY (owner_user_id, device_id)
        REFERENCES devices (owner_user_id, id)
) ENGINE = InnoDB;

-- Learning event store (Sprint 26, migration 4). Every study action of a learner is an IMMUTABLE event in time: a
-- lesson started, a video milestone, an exercise submitted, a review passed or failed, a note taken, a tick of focus.
-- The relational tables above say where the learner IS; this says what they DID and when, which is what retention
-- and the coach are computed from. Rows are only ever inserted: nothing in the platform updates or deletes one.
--
-- client_id is the id the device gave the event: sending the same batch again (a retry after a lost answer) finds it
-- already there and changes nothing. occurred_at is when it happened on the device; received_at is when the bridge
-- stored it (an offline device sends old events late), which is what throughput is measured on. device_id is the
-- device of the SESSION that sent it, never a value from the request.
CREATE TABLE IF NOT EXISTS learning_events (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      CHAR(36)     NOT NULL,
    client_id    VARCHAR(64)  NOT NULL,
    device_id    VARCHAR(64)  NULL,
    event_type   VARCHAR(40)  NOT NULL,
    concept_id   VARCHAR(190) NULL,
    occurred_at  DATETIME(3)  NOT NULL,
    received_at  DATETIME(3)  NOT NULL,
    payload      JSON         NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_events_client (user_id, client_id),
    KEY ix_events_user_time (user_id, occurred_at),
    KEY ix_events_user_concept (user_id, concept_id),
    KEY ix_events_received (received_at),
    CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_events_type CHECK (event_type IN ('LESSON_STARTED', 'VIDEO_MILESTONE', 'EXERCISE_SUBMITTED',
        'REVIEW_PASSED', 'REVIEW_FAILED', 'NOTE_TAKEN', 'SESSION_FOCUS_TICK'))
) ENGINE = InnoDB;

-- Which migrations this database has had (1 = Sprint 21 baseline, 2 = ownership, 3 = sync model v3, 4 = learning event store).
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INT          NOT NULL,
    name        VARCHAR(80)  NOT NULL,
    applied_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (version)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS manager_feedbacks (
    id              VARCHAR(64)  PRIMARY KEY,
    student_id      CHAR(36)     NOT NULL,
    manager_id      CHAR(36)     NOT NULL,
    goal            VARCHAR(255) NOT NULL,
    notes           TEXT,
    student_reply   TEXT         NULL,
    student_ack_at  DATETIME(3)  NULL,
    sprint_tag      VARCHAR(64),
    feedback_type   VARCHAR(32)  DEFAULT 'MENTORSHIP',
    status          VARCHAR(32)  DEFAULT 'ACTIVE',
    created_at      DATETIME(3)  NOT NULL,
    updated_at      DATETIME(3)  NOT NULL,
    KEY ix_fb_student_status (student_id, status, updated_at),
    CONSTRAINT fk_fb_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_fb_manager FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- What a learner did in the API governance exercises and in the War Room Lab, kept in MySQL so leadership can
-- read it from any device (the browser's localStorage stays the immediate cache).
CREATE TABLE IF NOT EXISTS user_governance_decisions (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    user_id        CHAR(36)     NOT NULL,
    request_id     VARCHAR(64)  NOT NULL,
    status         VARCHAR(24)  NOT NULL,
    attempts       INT          NOT NULL DEFAULT 1,
    auditor_notes  TEXT         NULL,
    decided_at     DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ugd_user_request (user_id, request_id),
    CONSTRAINT fk_ugd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS user_incident_resolutions (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    user_id          CHAR(36)     NOT NULL,
    incident_id      VARCHAR(64)  NOT NULL,
    selected_option  VARCHAR(64)  NOT NULL,
    is_correct       TINYINT(1)   NOT NULL,
    attempts         INT          NOT NULL DEFAULT 1,
    resolved_at      DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_uir_user_incident (user_id, incident_id),
    CONSTRAINT fk_uir_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS user_openapi_audits (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      CHAR(36)     NOT NULL,
    contract_id  VARCHAR(64)  NOT NULL,
    attempts     INT          NOT NULL DEFAULT 1,
    audited_at   DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_uoa_user_contract (user_id, contract_id),
    CONSTRAINT fk_uoa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS user_engineering_activities (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id CHAR(36) NOT NULL,
    activity_id VARCHAR(64) NOT NULL,
    recorded TINYINT(1) NOT NULL,
    observed_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_uea_user_activity (user_id, activity_id),
    CONSTRAINT fk_uea_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- The daily War Room streak: the run of consecutive UTC days ending at last_date_utc (a reader decides whether the
-- run is still alive: it is when last_date_utc is today or yesterday).
CREATE TABLE IF NOT EXISTS user_incident_streaks (
    user_id         CHAR(36)     NOT NULL,
    current_streak  INT          NOT NULL DEFAULT 0,
    last_date_utc   VARCHAR(10)  NOT NULL,
    updated_at      DATETIME(3)  NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_uis_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- Records a learner cleared on purpose. A device that still holds an older copy of one of them cannot send it back
-- as a new record, and learns from the answer that it was cleared.
CREATE TABLE IF NOT EXISTS user_governance_tombstones (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    user_id     CHAR(36)     NOT NULL,
    channel     VARCHAR(16)  NOT NULL,
    record_id   VARCHAR(64)  NOT NULL,
    removed_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ugt_user_record (user_id, channel, record_id),
    CONSTRAINT fk_ugt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE = InnoDB;
