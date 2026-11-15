package com.devlife.events;

import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;

// What a learning event may say, by type. A payload that does not match is REJECTED (that event alone; the rest of the
// batch is stored), so the store only ever holds events the analytics can rely on. Strict on purpose: an unknown field
// is refused, because a silently ignored field is one the analytics would believe was recorded.
//
//   LESSON_STARTED      the learner opened a lesson's video for the first time   {source?}
//   VIDEO_MILESTONE     they reached 25, 50, 75 or 100 % of it                    {percent, positionSeconds?, durationSeconds?}
//   EXERCISE_SUBMITTED  they answered a practice exercise                         {exerciseId, correct, score?, attempts?}
//   REVIEW_PASSED       they finished a spaced review and passed                  {correct, total, scoreBefore?, scoreAfter?}
//   REVIEW_FAILED       ... and did not                                           (the same)
//   NOTE_TAKEN          they wrote or edited a note                               {action: created|edited, length}
//   SESSION_FOCUS_TICK  a slice of time they were really studying                 {seconds: 1..300}
public final class LearningEventSchema {

    public static final List<String> TYPES = List.of("LESSON_STARTED", "VIDEO_MILESTONE", "EXERCISE_SUBMITTED",
            "REVIEW_PASSED", "REVIEW_FAILED", "NOTE_TAKEN", "SESSION_FOCUS_TICK");

    public static final int MAX_ID_LENGTH = 190;
    public static final int MAX_PAYLOAD_BYTES = 4096;

    private static final Set<Integer> MILESTONES = Set.of(25, 50, 75, 100);
    private static final Map<String, Set<String>> ALLOWED = Map.of(
            "LESSON_STARTED", Set.of("source"),
            "VIDEO_MILESTONE", Set.of("percent", "positionSeconds", "durationSeconds"),
            "EXERCISE_SUBMITTED", Set.of("exerciseId", "correct", "score", "attempts"),
            "REVIEW_PASSED", Set.of("correct", "total", "scoreBefore", "scoreAfter"),
            "REVIEW_FAILED", Set.of("correct", "total", "scoreBefore", "scoreAfter"),
            "NOTE_TAKEN", Set.of("action", "length"),
            "SESSION_FOCUS_TICK", Set.of("seconds"));

    private LearningEventSchema() {
    }

    private static StorageException invalid(String message) {
        return new StorageException(StorageErrorCode.INVALID_DATA, message);
    }

    public static boolean needsConcept(String type) {
        return !type.equals("SESSION_FOCUS_TICK");
    }

    public static void validate(String type, String conceptId, JsonNode payload) throws StorageException {
        if (!TYPES.contains(type)) {
            throw invalid("unknown eventType '" + type + "'");
        }

        if (conceptId == null || conceptId.isBlank()) {
            if (needsConcept(type)) {
                throw invalid(type + " needs a conceptId");
            }
        } else if (conceptId.length() > MAX_ID_LENGTH) {
            throw invalid("conceptId is longer than " + MAX_ID_LENGTH + " characters");
        }

        if (payload == null || !payload.isObject()) {
            throw invalid("payload must be an object");
        }

        Iterator<String> names = payload.fieldNames();

        while (names.hasNext()) {
            String name = names.next();

            if (!ALLOWED.get(type).contains(name)) {
                throw invalid(type + " has no field '" + name + "'");
            }
        }

        switch (type) {
            case "LESSON_STARTED" -> optionalText(payload, "source", 40);
            case "VIDEO_MILESTONE" -> {
                int percent = wholeNumber(payload, "percent", 0, 100, true);

                if (!MILESTONES.contains(percent)) {
                    throw invalid("percent must be 25, 50, 75 or 100");
                }

                optionalNumber(payload, "positionSeconds");
                optionalNumber(payload, "durationSeconds");
            }
            case "EXERCISE_SUBMITTED" -> {
                String exercise = text(payload, "exerciseId");

                if (exercise.isBlank() || exercise.length() > MAX_ID_LENGTH) {
                    throw invalid("exerciseId must be 1 to " + MAX_ID_LENGTH + " characters");
                }

                if (!payload.path("correct").isBoolean()) {
                    throw invalid("'correct' must be true or false");
                }

                optionalNumber(payload, "score");

                if (payload.has("attempts")) {
                    wholeNumber(payload, "attempts", 1, 10_000, true);
                }
            }
            case "REVIEW_PASSED", "REVIEW_FAILED" -> {
                int total = wholeNumber(payload, "total", 1, 1000, true);
                int correct = wholeNumber(payload, "correct", 0, 1000, true);

                if (correct > total) {
                    throw invalid("'correct' cannot be more than 'total'");
                }

                optionalNumber(payload, "scoreBefore");
                optionalNumber(payload, "scoreAfter");
            }
            case "NOTE_TAKEN" -> {
                String action = text(payload, "action");

                if (!action.equals("created") && !action.equals("edited")) {
                    throw invalid("action must be 'created' or 'edited'");
                }

                wholeNumber(payload, "length", 0, 1_000_000, true);
            }
            case "SESSION_FOCUS_TICK" -> wholeNumber(payload, "seconds", 1, 300, true);
            default -> throw invalid("unknown eventType '" + type + "'");
        }
    }

    private static String text(JsonNode node, String field) throws StorageException {
        if (!node.path(field).isTextual()) {
            throw invalid("'" + field + "' must be a text");
        }

        return node.path(field).asText();
    }

    private static void optionalText(JsonNode node, String field, int max) throws StorageException {
        if (node.has(field) && (!node.path(field).isTextual() || node.path(field).asText().length() > max)) {
            throw invalid("'" + field + "' must be a text of at most " + max + " characters");
        }
    }

    private static void optionalNumber(JsonNode node, String field) throws StorageException {
        if (node.has(field) && (!node.path(field).isNumber() || node.path(field).asDouble() < 0 || Double.isNaN(node.path(field).asDouble()))) {
            throw invalid("'" + field + "' must be a number of zero or more");
        }
    }

    private static int wholeNumber(JsonNode node, String field, int min, int max, boolean required) throws StorageException {
        JsonNode value = node.path(field);

        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            if (!required && value.isMissingNode()) {
                return min;
            }

            throw invalid("'" + field + "' must be a whole number");
        }

        int number = value.asInt();

        if (number < min || number > max) {
            throw invalid("'" + field + "' must be between " + min + " and " + max);
        }

        return number;
    }
}
