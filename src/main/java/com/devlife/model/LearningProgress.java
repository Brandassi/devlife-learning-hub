package com.devlife.model;

import java.util.Map;

/**
 * Study progress resolved for every concept of the knowledge structure.
 *
 * @param statusById       concept id to "estudado", "estudando" or "proximo"
 * @param currentConceptId first concept not completed yet (the last one when the course is done)
 * @param nextConceptId    concept right after the current one, null when there is none
 * @param completed        number of completed concepts
 * @param total            number of concepts in the course
 */
public record LearningProgress(
        Map<String, String> statusById,
        String currentConceptId,
        String nextConceptId,
        int completed,
        int total) {

    public static final String COMPLETED = "estudado";
    public static final String CURRENT = "estudando";
    public static final String PENDING = "proximo";
}
