package com.devlife.persistence;

import com.fasterxml.jackson.databind.JsonNode;

// Where the learner's data is kept, per user: every call takes the id of the
// authenticated user, a load returns only that user's rows and a save replaces only
// that user's rows, so no call can read or change another user's data.
//
// One load/save pair per section of the backup file; every section is a JSON object
// with the shape of the backup schema (docs/persistence.md). A save replaces the whole
// section; a load returns an empty section, never null, when nothing was saved.
//
// Generated content (concepts, graph, resources...) is not part of it.
public interface StorageProvider {

    String name();

    JsonNode loadProgress(String userId) throws StorageException;

    void saveProgress(String userId, JsonNode progress) throws StorageException;

    JsonNode loadTimeline(String userId) throws StorageException;

    void saveTimeline(String userId, JsonNode timeline) throws StorageException;

    JsonNode loadReviews(String userId) throws StorageException;

    void saveReviews(String userId, JsonNode reviews) throws StorageException;

    // The exercise attempts (the "practice" section).
    JsonNode loadExercises(String userId) throws StorageException;

    void saveExercises(String userId, JsonNode practice) throws StorageException;

    JsonNode loadXp(String userId) throws StorageException;

    void saveXp(String userId, JsonNode xp) throws StorageException;

    JsonNode loadMastery(String userId) throws StorageException;

    void saveMastery(String userId, JsonNode mastery) throws StorageException;

    JsonNode loadNotes(String userId) throws StorageException;

    void saveNotes(String userId, JsonNode notes) throws StorageException;

    // Every section at once; a save is one transaction: all or nothing.
    JsonNode loadSnapshot(String userId) throws StorageException;

    void saveSnapshot(String userId, JsonNode snapshot) throws StorageException;

    StorageHealth health();
}
