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
    CONSTRAINT chk_users_role CHECK (role IN ('ADMIN', 'STUDENT')),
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

-- Foundation of conflict handling (Sprint 22): where a conflict between two devices
-- of the same user will be recorded. Nothing writes or reads it yet.
CREATE TABLE IF NOT EXISTS conflict_records (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    user_id     CHAR(36)     NOT NULL,
    device_id   VARCHAR(64)  NULL,
    state       VARCHAR(20)  NOT NULL DEFAULT 'DETECTED',
    created_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    KEY ix_conflicts_user_state (user_id, state),
    CONSTRAINT fk_conflicts_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT chk_conflicts_state CHECK (state IN ('DETECTED', 'RESOLVED', 'DISMISSED'))
) ENGINE = InnoDB;

-- Which migrations this database has had (1 = Sprint 21 baseline, 2 = ownership).
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INT          NOT NULL,
    name        VARCHAR(80)  NOT NULL,
    applied_at  DATETIME(3)  NOT NULL,
    PRIMARY KEY (version)
) ENGINE = InnoDB
