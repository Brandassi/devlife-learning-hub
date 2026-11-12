package com.devlife.persistence;

// Why a storage operation failed, in terms the caller can act on. The names
// are part of the HTTP contract: the frontend maps each one to a message.
public enum StorageErrorCode {
    // Nothing is listening on the host and port.
    CONNECTION_REFUSED(503),
    // The database server cannot be reached (host unknown, timeout, dropped).
    DATABASE_UNAVAILABLE(503),
    // User or password rejected, or not allowed on the database.
    INVALID_CREDENTIALS(503),
    // The server is up but the database does not exist.
    MISSING_DATABASE(503),
    // The database exists but tables are missing.
    MISSING_SCHEMA(503),
    // The data sent does not match the schema.
    INVALID_DATA(400),
    // storage.mode=local: the server does not touch MySQL.
    STORAGE_DISABLED(409),
    NOT_FOUND(404),
    PAYLOAD_TOO_LARGE(413),
    INTERNAL(500),

    // Authentication and permissions (com.devlife.auth). Names are part of the
    // HTTP contract, like the ones above.
    // No session token, or one the server does not know.
    UNAUTHENTICATED(401),
    // The session existed and has run out (or was ended).
    SESSION_EXPIRED(401),
    // Wrong user or password. Never says which of the two.
    LOGIN_FAILED(401),
    // The account is disabled.
    ACCOUNT_DISABLED(403),
    // Signed in, but the role does not allow it.
    FORBIDDEN(403),
    // A field of the request is not acceptable; the error names the field.
    VALIDATION_FAILED(422),
    // The username or the email is already taken, or the change would leave no administrator.
    CONFLICT(409),
    // An administrator already exists: the bootstrap is closed.
    BOOTSTRAP_UNAVAILABLE(409),
    TOO_MANY_ATTEMPTS(429);

    private final int httpStatus;

    StorageErrorCode(int httpStatus) {
        this.httpStatus = httpStatus;
    }

    public int httpStatus() {
        return httpStatus;
    }
}
