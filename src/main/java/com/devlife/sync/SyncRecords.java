package com.devlife.sync;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;

// The learner's data seen as LOGICAL RECORDS: the unit that is versioned, synchronized and, only when two
// devices change the same one, put in conflict. A record is addressed by (section, key):
//
//   progress  one lesson                  key = concept id     (and "@last": the lesson to resume)
//   timeline  the dates of one lesson     key = concept id
//   reviews   schedule + history of one   key = concept id
//   practice  the latest attempt          key = exercise id
//   xp        the award of one exercise   key = exercise id
//   notes     one lesson's note (a text)  key = concept id
//   mastery   derived; the last writer wins
//
// explode() turns a section of the backup schema into records; assemble() does the opposite, and the learner
// tables are written from what it returns.
public final class SyncRecords {

    public static final List<String> SECTIONS = List.of("progress", "timeline", "reviews", "practice", "xp", "notes", "mastery");
    public static final String LAST = "@last";

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

    private SyncRecords() {
    }

    // Every record of a section, by key. Anything that is not a record of the section is ignored.
    public static Map<String, JsonNode> explode(String section, JsonNode data) {
        Map<String, JsonNode> records = new TreeMap<>();

        if (data == null || !data.isObject()) {
            return records;
        }

        switch (section) {
            case "progress" -> {
                fields(data.path("concepts")).forEach(entry -> {
                    JsonNode record = entry.getValue();
                    ObjectNode copy = JSON.objectNode();

                    for (String field : List.of("currentTime", "duration", "watchedPercent", "status")) {
                        if (record.has(field)) {
                            copy.set(field, record.get(field));
                        }
                    }

                    records.put(entry.getKey(), copy);
                });

                if (data.path("lastConceptId").isTextual()) {
                    records.put(LAST, JSON.objectNode().put("conceptId", data.path("lastConceptId").asText()));
                }
            }
            case "timeline" -> {
                for (JsonNode lesson : data.path("lessons")) {
                    if (!lesson.path("conceptId").isTextual()) {
                        continue;
                    }

                    ObjectNode dates = JSON.objectNode();

                    for (String field : List.of("startedAt", "completedAt")) {
                        if (lesson.path(field).isTextual()) {
                            dates.put(field, lesson.path(field).asText());
                        }
                    }

                    if (dates.size() > 0) {
                        records.put(lesson.path("conceptId").asText(), dates);
                    }
                }
            }
            case "reviews" -> {
                JsonNode schedule = data.path("schedule");
                JsonNode history = data.path("history");
                TreeSet<String> keys = new TreeSet<>();

                fields(schedule).forEach(entry -> keys.add(entry.getKey()));
                fields(history).forEach(entry -> keys.add(entry.getKey()));

                for (String key : keys) {
                    ObjectNode record = JSON.objectNode();

                    record.set("schedule", schedule.has(key) ? schedule.get(key) : emptySchedule());
                    record.set("history", history.path(key).isArray() ? history.get(key) : JSON.arrayNode());
                    records.put(key, record);
                }
            }
            case "practice" -> fields(data.path("results")).forEach(entry -> records.put(entry.getKey(), entry.getValue()));
            case "xp" -> fields(data.path("awards")).forEach(entry -> records.put(entry.getKey(), entry.getValue()));
            case "notes" -> fields(data.path("concepts")).forEach(entry -> {
                if (entry.getValue().isTextual() && !entry.getValue().asText().isBlank()) {
                    records.put(entry.getKey(), entry.getValue());
                }
            });
            case "mastery" -> fields(data.path("concepts")).forEach(entry -> records.put(entry.getKey(), entry.getValue()));
            default -> {
                // Not a section of the learner's data.
            }
        }

        return records;
    }

    // A section in the shape of the backup schema, from its live records.
    public static ObjectNode assemble(String section, Map<String, JsonNode> records) {
        ObjectNode out = JSON.objectNode();

        switch (section) {
            case "progress" -> {
                ObjectNode concepts = out.putObject("concepts");

                records.forEach((key, value) -> {
                    if (!key.equals(LAST)) {
                        concepts.set(key, value);
                    }
                });

                JsonNode last = records.get(LAST);

                out.put("lastConceptId", last != null && last.path("conceptId").isTextual() ? last.path("conceptId").asText() : null);
            }
            case "timeline" -> {
                ArrayNode lessons = out.putArray("lessons");

                records.forEach((key, value) -> {
                    ObjectNode lesson = lessons.addObject();

                    lesson.put("conceptId", key);
                    value.fields().forEachRemaining(field -> lesson.set(field.getKey(), field.getValue()));
                });
            }
            case "reviews" -> {
                ObjectNode schedule = out.putObject("schedule");
                ObjectNode history = out.putObject("history");

                records.forEach((key, value) -> {
                    schedule.set(key, value.path("schedule"));

                    if (value.path("history").isArray() && value.path("history").size() > 0) {
                        history.set(key, value.path("history"));
                    }
                });
            }
            case "practice" -> {
                ObjectNode results = out.putObject("results");

                records.forEach(results::set);
            }
            case "xp" -> {
                ObjectNode awards = out.putObject("awards");

                records.forEach(awards::set);
            }
            case "notes" -> {
                ObjectNode concepts = out.putObject("concepts");

                records.forEach(concepts::set);
            }
            case "mastery" -> {
                out.put("snapshotAt", ISO.format(Instant.now()));

                ObjectNode concepts = out.putObject("concepts");

                records.forEach(concepts::set);
            }
            default -> {
                // Nothing to assemble.
            }
        }

        return out;
    }

    private static ObjectNode emptySchedule() {
        ObjectNode schedule = JSON.objectNode();

        schedule.putNull("lastReviewedAt");
        schedule.putNull("lastInteractionAt");
        schedule.put("reviewCount", 0);
        schedule.put("successfulReviews", 0);
        schedule.put("failedReviews", 0);
        schedule.put("reviewScore", 0);

        return schedule;
    }

    private static List<Map.Entry<String, JsonNode>> fields(JsonNode object) {
        List<Map.Entry<String, JsonNode>> list = new ArrayList<>();

        if (object != null && object.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> iterator = object.fields();

            iterator.forEachRemaining(list::add);
        }

        list.sort(Map.Entry.comparingByKey(Comparator.naturalOrder()));

        return list;
    }
}
