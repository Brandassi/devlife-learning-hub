package com.devlife.persistence;

import com.fasterxml.jackson.databind.JsonNode;

// The provider of storage.mode=local: the server never touches MySQL. The data
// stays in the browser, so every operation says so.
final class DisabledStorageProvider implements StorageProvider {

    private static StorageException disabled() {
        return new StorageException(StorageErrorCode.STORAGE_DISABLED,
                "storage.mode=local: set storage.mode=mysql or hybrid to use MySQL");
    }

    @Override
    public String name() {
        return "disabled";
    }

    @Override
    public JsonNode loadProgress(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveProgress(String userId, JsonNode progress) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadTimeline(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveTimeline(String userId, JsonNode timeline) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadReviews(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveReviews(String userId, JsonNode reviews) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadExercises(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveExercises(String userId, JsonNode practice) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadXp(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveXp(String userId, JsonNode xp) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadMastery(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveMastery(String userId, JsonNode mastery) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadNotes(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveNotes(String userId, JsonNode notes) throws StorageException {
        throw disabled();
    }

    @Override
    public JsonNode loadSnapshot(String userId) throws StorageException {
        throw disabled();
    }

    @Override
    public void saveSnapshot(String userId, JsonNode snapshot) throws StorageException {
        throw disabled();
    }

    @Override
    public StorageHealth health() {
        return StorageHealth.disabled(name());
    }
}
