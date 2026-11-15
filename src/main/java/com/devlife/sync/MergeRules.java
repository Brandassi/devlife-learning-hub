package com.devlife.sync;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

// What the server does when a device sends a change to a record. Pure: no database, no clock, so every rule
// can be tested alone.
//
// A change is CONCURRENT when the device based it on a version other than the one the server holds: somebody
// else changed the same logical record in the meantime. Only then are the rules of the section applied, and
// only then can there be a conflict. A change based on the current version (a normal, sequential edit) is just
// applied, and a change to a different record never meets another device's at all.
//
//   progress   highest progress wins (field by field: watched percent, then status)
//   timeline   append-only: the union, the earliest date of each event is kept
//   reviews    newest review wins; the history is the union of both
//   practice   newest attempt wins; attempts is the larger count
//   xp         an award is given once: the first one stays
//   notes      manual: the server keeps its text and the conflict waits for the person
//   mastery    derived data: the last writer wins
public final class MergeRules {

    // The base version of a change that does not know one (the whole-section API of earlier sprints): when the
    // record exists it counts as concurrent, so nothing is ever overwritten blindly.
    public static final long UNKNOWN_BASE = -1;
    // The base version of an explicit replacement (an administrator restoring a backup): applied as it is.
    public static final long REPLACE = -2;

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final Map<String, Integer> RANK = Map.of("NOT_STARTED", 0, "IN_PROGRESS", 1, "REVIEW_NEEDED", 2, "COMPLETED", 3);

    // numbers are compared by value: 10 and 10.0 are the same number
    private static final Comparator<JsonNode> BY_VALUE = (a, b) -> {
        if (a.isNumber() && b.isNumber()) {
            return Double.compare(a.doubleValue(), b.doubleValue());
        }

        return a.equals(b) ? 0 : 1;
    };

    public enum Rule { NONE, HIGHEST_PROGRESS_WINS, APPEND_ONLY, NEWEST_REVIEW_WINS, NEWEST_ATTEMPT_WINS, FIRST_AWARD_WINS, MANUAL, LAST_WRITER_WINS }

    // value is what the record becomes (null = deleted). changed says whether the server's record changes.
    // conflict: the same record was changed from the same base on two devices and the values differ.
    // manual: the person has to decide (the server kept its value).
    public record Decision(JsonNode value, boolean changed, boolean conflict, boolean manual, Rule rule) {
    }

    private MergeRules() {
    }

    public static boolean same(JsonNode a, JsonNode b) {
        boolean aNone = a == null || a.isNull() || a.isMissingNode();
        boolean bNone = b == null || b.isNull() || b.isMissingNode();

        if (aNone || bNone) {
            return aNone && bNone;
        }

        return a.equals(BY_VALUE, b);
    }

    // current: the live value, or null (absent or deleted). exists: a row exists (it may be a tombstone).
    public static Decision decide(String section, String key, JsonNode current, boolean exists, long currentVersion,
            long baseVersion, JsonNode incoming) {
        boolean deleting = incoming == null || incoming.isNull();
        boolean concurrent = exists && baseVersion != REPLACE && baseVersion != currentVersion;

        // Only notes are ever deleted by a device, and an explicit replacement may delete anything.
        if (deleting && !section.equals("notes") && baseVersion != REPLACE) {
            return keep(current);
        }

        if (deleting) {
            if (current == null) {
                return keep(null);
            }

            return concurrent && section.equals("notes")
                    ? manual(current)
                    : new Decision(null, true, false, false, Rule.NONE);
        }

        // A note deleted on one device and edited on another from the same base: the person decides; the
        // server keeps the deletion and the edited text stays in the conflict record.
        if (current == null && concurrent && section.equals("notes")) {
            return manual(null);
        }

        if (current == null || baseVersion == REPLACE) {
            return result(current, incoming, false, Rule.NONE, false);
        }

        return switch (section) {
            case "progress" -> key.equals(SyncRecords.LAST)
                    ? result(current, incoming, false, Rule.LAST_WRITER_WINS, false)
                    : concurrent
                            ? result(current, progress(current, incoming), !same(current, incoming), Rule.HIGHEST_PROGRESS_WINS, false)
                            : result(current, incoming, false, Rule.NONE, false);
            case "timeline" -> result(current, timeline(current, incoming), false, Rule.APPEND_ONLY, false);
            case "reviews" -> result(current, review(current, incoming, concurrent), concurrent && !same(current, incoming),
                    Rule.NEWEST_REVIEW_WINS, false);
            case "practice" -> concurrent
                    ? result(current, practice(current, incoming), !same(current, incoming), Rule.NEWEST_ATTEMPT_WINS, false)
                    : result(current, incoming, false, Rule.NONE, false);
            case "xp" -> keep(current);
            case "notes" -> concurrent
                    ? (same(current, incoming) ? keep(current) : manual(current))
                    : result(current, incoming, false, Rule.NONE, false);
            default -> result(current, incoming, false, Rule.LAST_WRITER_WINS, false);
        };
    }

    private static Decision keep(JsonNode current) {
        return new Decision(current, false, false, false, Rule.NONE);
    }

    private static Decision manual(JsonNode current) {
        return new Decision(current, false, true, true, Rule.MANUAL);
    }

    private static Decision result(JsonNode current, JsonNode value, boolean conflict, Rule rule, boolean manual) {
        return new Decision(value, !same(current, value), conflict, manual, rule);
    }

    // progress -------------------------------------------------------------------------------------

    private static int rank(JsonNode record) {
        return RANK.getOrDefault(record.path("status").asText(""), 0);
    }

    static JsonNode progress(JsonNode current, JsonNode incoming) {
        double currentPercent = current.path("watchedPercent").asDouble();
        double incomingPercent = incoming.path("watchedPercent").asDouble();
        boolean incomingLeads = incomingPercent > currentPercent
                || (incomingPercent == currentPercent && rank(incoming) > rank(current));
        ObjectNode merged = (incomingLeads ? incoming : current).deepCopy();

        // the position and the duration come from the record that is furthest along; the status is the highest
        merged.set("status", (rank(incoming) > rank(current) ? incoming : current).get("status"));

        return merged;
    }

    // timeline -------------------------------------------------------------------------------------

    static JsonNode timeline(JsonNode current, JsonNode incoming) {
        ObjectNode merged = JSON.objectNode();

        for (String field : List.of("startedAt", "completedAt")) {
            String a = current.path(field).isTextual() ? current.path(field).asText() : null;
            String b = incoming.path(field).isTextual() ? incoming.path(field).asText() : null;
            String earliest = a == null ? b : b == null ? a : (a.compareTo(b) <= 0 ? a : b);

            if (earliest != null) {
                merged.put(field, earliest);
            }
        }

        return merged;
    }

    // reviews --------------------------------------------------------------------------------------

    static JsonNode review(JsonNode current, JsonNode incoming, boolean concurrent) {
        ObjectNode merged = JSON.objectNode();
        JsonNode schedule = !concurrent || newer(incoming.path("schedule"), current.path("schedule"))
                ? incoming.path("schedule") : current.path("schedule");
        TreeMap<String, JsonNode> history = new TreeMap<>();

        for (JsonNode list : List.of(current.path("history"), incoming.path("history"))) {
            for (JsonNode item : list) {
                history.putIfAbsent(item.path("at").asText() + "|" + item.path("outcome").asText(), item);
            }
        }

        ArrayNode entries = JSON.arrayNode();

        history.values().forEach(entries::add);
        merged.set("schedule", schedule);
        merged.set("history", entries);

        return merged;
    }

    // is `a` strictly newer than `b`: the later review, then more reviews, then the later interaction
    private static boolean newer(JsonNode a, JsonNode b) {
        List<Integer> order = new ArrayList<>();

        order.add(compare(a.path("lastReviewedAt"), b.path("lastReviewedAt")));
        order.add(Integer.compare(a.path("reviewCount").asInt(), b.path("reviewCount").asInt()));
        order.add(compare(a.path("lastInteractionAt"), b.path("lastInteractionAt")));

        return order.stream().filter(value -> value != 0).findFirst().orElse(0) > 0;
    }

    private static int compare(JsonNode a, JsonNode b) {
        String left = a.isTextual() ? a.asText() : "";
        String right = b.isTextual() ? b.asText() : "";

        return left.compareTo(right);
    }

    // practice -------------------------------------------------------------------------------------

    static JsonNode practice(JsonNode current, JsonNode incoming) {
        ObjectNode merged = (compare(incoming.path("lastAttemptAt"), current.path("lastAttemptAt")) > 0 ? incoming : current).deepCopy();

        merged.put("attempts", Math.max(current.path("attempts").asInt(), incoming.path("attempts").asInt()));

        return merged;
    }
}
