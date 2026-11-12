package com.devlife.persistence;

public class StorageException extends Exception {

    private final StorageErrorCode code;
    // The request field a validation failure is about; null otherwise.
    private final String field;

    public StorageException(StorageErrorCode code, String message) {
        super(message);
        this.code = code;
        this.field = null;
    }

    public StorageException(StorageErrorCode code, String message, String field) {
        super(message);
        this.code = code;
        this.field = field;
    }

    public StorageException(StorageErrorCode code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
        this.field = null;
    }

    public StorageErrorCode code() {
        return code;
    }

    public String field() {
        return field;
    }
}
