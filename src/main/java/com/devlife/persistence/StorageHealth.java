package com.devlife.persistence;

import java.util.List;

// The answer to "is storage working?". status is "ok", "error" or "disabled".
public record StorageHealth(
        String status,
        String provider,
        StorageErrorCode errorCode,
        String message,
        List<String> missingTables) {

    public static StorageHealth ok(String provider) {
        return new StorageHealth("ok", provider, null, null, List.of());
    }

    public static StorageHealth disabled(String provider) {
        return new StorageHealth("disabled", provider, null, "storage.mode=local: MySQL is not used", List.of());
    }

    public static StorageHealth error(String provider, StorageException error, List<String> missingTables) {
        return new StorageHealth("error", provider, error.code(), error.getMessage(), missingTables);
    }
}
