package com.devlife.service;

import com.devlife.model.ConceptDto;
import com.devlife.model.CourseDto;
import com.devlife.model.GraphDto;
import com.devlife.model.KnowledgeAreaDto;
import com.devlife.model.KnowledgeConcept;
import com.devlife.model.LearningProgress;
import com.fasterxml.jackson.annotation.JsonAutoDetect.Visibility;
import com.fasterxml.jackson.annotation.PropertyAccessor;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class KnowledgeStructureMapper {

    public static final String COURSE_ID = "java";
    public static final String COURSE_TITLE = "Curso Java SE Completo";
    public static final String ORIGIN = "Curso Java SE Completo - XTI";
    public static final String PREREQUISITE = "prerequisite";
    public static final String RELATED = "related";

    private static final Map<String, String> AREA_TITLES = Map.of(
            "fundamentals", "Fundamentos",
            "structures", "Estruturas",
            "oop", "Orientação a Objetos",
            "collections", "Coleções",
            "exceptions", "Exceções",
            "io", "Entrada e Saída",
            "gui", "Interface Gráfica",
            "threads", "Threads",
            "jdbc", "JDBC");

    // The DTOs expose no accessors, so they are populated through their fields.
    private final ObjectMapper dtoFactory = new ObjectMapper()
            .setVisibility(PropertyAccessor.FIELD, Visibility.ANY);

    public static String slug(String text) {
        if (text == null) {
            return "";
        }

        String normalized = Normalizer.normalize(text.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase()
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");

        return normalized;
    }

    public static String conceptId(KnowledgeConcept item) {
        if (item == null) {
            return "";
        }
        if (item.getId() != null && !item.getId().isBlank()) {
            return slug(item.getId());
        }
        return slug(item.getConcept());
    }

    private Map<String, String> buildReferenceIndex(List<KnowledgeConcept> source) {
        Map<String, String> refs = new LinkedHashMap<>();
        for (KnowledgeConcept item : source) {
            String canonicalId = conceptId(item);
            if (!canonicalId.isEmpty()) {
                refs.putIfAbsent(canonicalId, canonicalId);
                String byTitle = slug(item.getConcept());
                if (!byTitle.isEmpty()) {
                    refs.putIfAbsent(byTitle, canonicalId);
                }
            }
        }
        return refs;
    }

    public List<ConceptDto> toConcepts(List<KnowledgeConcept> source, LearningProgress progress) {
        List<ConceptDto> concepts = new ArrayList<>();
        Map<String, String> referenceIndex = buildReferenceIndex(source);

        for (KnowledgeConcept item : uniqueConcepts(source).values()) {
            Set<String> prerequisiteIds = new LinkedHashSet<>();
            Set<String> relatedIds = new LinkedHashSet<>();
            String id = conceptId(item);

            for (String name : item.getDependsOn()) {
                addReference(prerequisiteIds, id, name, referenceIndex);
            }
            for (String name : item.getRelatedConcepts()) {
                addReference(relatedIds, id, name, referenceIndex);
            }

            Map<String, Object> values = new LinkedHashMap<>();
            values.put("id", id);
            values.put("title", item.getConcept());
            values.put("description", item.getDescription());
            values.put("status", progress.statusById().get(id));
            values.put("areaId", item.getArea());
            values.put("origin", ORIGIN);
            values.put("prerequisiteIds", new ArrayList<>(prerequisiteIds));
            values.put("relatedIds", new ArrayList<>(relatedIds));

            concepts.add(dtoFactory.convertValue(values, ConceptDto.class));
        }

        return concepts;
    }

    public List<KnowledgeAreaDto> toKnowledgeAreas(List<KnowledgeConcept> source, LearningProgress progress) {
        Map<String, List<String>> idsByArea = new LinkedHashMap<>();

        for (KnowledgeConcept item : uniqueConcepts(source).values()) {
            idsByArea
                    .computeIfAbsent(item.getArea(), key -> new ArrayList<>())
                    .add(conceptId(item));
        }

        List<KnowledgeAreaDto> areas = new ArrayList<>();

        for (Map.Entry<String, List<String>> entry : idsByArea.entrySet()) {
            int learned = (int) entry.getValue().stream()
                    .filter(id -> LearningProgress.COMPLETED.equals(progress.statusById().get(id)))
                    .count();

            Map<String, Object> values = new LinkedHashMap<>();
            values.put("id", entry.getKey());
            values.put("title", AREA_TITLES.getOrDefault(entry.getKey(), entry.getKey()));
            values.put("progress", percentage(learned, entry.getValue().size()));
            values.put("learnedConcepts", learned);
            values.put("totalConcepts", entry.getValue().size());
            values.put("conceptIds", entry.getValue());

            areas.add(dtoFactory.convertValue(values, KnowledgeAreaDto.class));
        }

        return areas;
    }

    public List<CourseDto> toCourses(LearningProgress progress) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("id", COURSE_ID);
        values.put("title", COURSE_TITLE);
        values.put("progress", percentage(progress.completed(), progress.total()));
        values.put("currentConceptId", progress.currentConceptId());
        values.put("nextConceptId", progress.nextConceptId());

        return List.of(dtoFactory.convertValue(values, CourseDto.class));
    }

    public GraphDto toGraph(List<KnowledgeConcept> source) {
        Map<String, KnowledgeConcept> concepts = uniqueConcepts(source);
        Map<String, String> referenceIndex = buildReferenceIndex(source);

        List<Map<String, Object>> nodes = new ArrayList<>();
        for (Map.Entry<String, KnowledgeConcept> entry : concepts.entrySet()) {
            Map<String, Object> node = new LinkedHashMap<>();
            node.put("id", entry.getKey());
            node.put("label", entry.getValue().getConcept());
            node.put("areaId", entry.getValue().getArea());
            nodes.add(node);
        }

        // Insertion-ordered "source->target" keys keep edges unique.
        Set<String> edgeKeys = new LinkedHashSet<>();
        List<Map<String, Object>> edges = new ArrayList<>();

        // dependsOn: the source must be learned before the target.
        for (Map.Entry<String, KnowledgeConcept> entry : concepts.entrySet()) {
            String target = entry.getKey();
            for (String name : entry.getValue().getDependsOn()) {
                String origin = referenceIndex.getOrDefault(slug(name), slug(name));
                if (isValidEdge(concepts, origin, target)
                        && edgeKeys.add(origin + "->" + target)) {
                    edges.add(edge(origin, target, PREREQUISITE));
                }
            }
        }

        // relatedConcepts: a see-also link, kept as its own type. A pair already
        // linked in either direction is not repeated.
        for (Map.Entry<String, KnowledgeConcept> entry : concepts.entrySet()) {
            String origin = entry.getKey();
            for (String name : entry.getValue().getRelatedConcepts()) {
                String target = referenceIndex.getOrDefault(slug(name), slug(name));
                if (isValidEdge(concepts, origin, target)
                        && !edgeKeys.contains(target + "->" + origin)
                        && edgeKeys.add(origin + "->" + target)) {
                    edges.add(edge(origin, target, RELATED));
                }
            }
        }

        requireAcyclicPrerequisites(edges);

        Map<String, Object> values = new LinkedHashMap<>();
        values.put("nodes", nodes);
        values.put("edges", edges);

        return dtoFactory.convertValue(values, GraphDto.class);
    }

    public ObjectMapper dtoMapper() {
        return dtoFactory;
    }

    private Map<String, KnowledgeConcept> uniqueConcepts(List<KnowledgeConcept> source) {
        Map<String, KnowledgeConcept> concepts = new LinkedHashMap<>();

        for (KnowledgeConcept item : source) {
            concepts.putIfAbsent(conceptId(item), item);
        }

        return concepts;
    }

    private double percentage(int part, int total) {
        if (total == 0) {
            return 0.0;
        }

        return Math.round(part * 10000.0 / total) / 100.0;
    }

    private void addReference(
            Set<String> ids,
            String ownId,
            String name,
            Map<String, String> referenceIndex) {
        String rawSlug = slug(name);
        String id = referenceIndex.getOrDefault(rawSlug, rawSlug);
        if (!id.isEmpty() && !id.equals(ownId)) {
            ids.add(id);
        }
    }

    private boolean isValidEdge(Map<String, KnowledgeConcept> concepts, String source, String target) {
        return !source.equals(target)
                && concepts.containsKey(source)
                && concepts.containsKey(target);
    }

    private Map<String, Object> edge(String source, String target, String type) {
        Map<String, Object> edge = new LinkedHashMap<>();
        edge.put("source", source);
        edge.put("target", target);
        edge.put("type", type);
        return edge;
    }

    // Prerequisites are an order: a cycle among them would leave its concepts
    // waiting for each other for good, so the export refuses to produce one.
    // Related edges have no order and are not checked.
    private void requireAcyclicPrerequisites(List<Map<String, Object>> edges) {
        Map<String, List<String>> next = new LinkedHashMap<>();
        for (Map<String, Object> edge : edges) {
            if (PREREQUISITE.equals(edge.get("type"))) {
                next.computeIfAbsent((String) edge.get("source"), key -> new ArrayList<>())
                        .add((String) edge.get("target"));
            }
        }

        Set<String> done = new LinkedHashSet<>();
        for (String start : next.keySet()) {
            findCycle(start, next, new ArrayList<>(), done);
        }
    }

    private void findCycle(String id, Map<String, List<String>> next, List<String> path, Set<String> done) {
        int position = path.indexOf(id);
        if (position >= 0) {
            List<String> cycle = new ArrayList<>(path.subList(position, path.size()));
            cycle.add(id);
            throw new IllegalStateException("Prerequisite cycle: " + String.join(" -> ", cycle));
        }
        if (!done.add(id)) {
            return;
        }

        path.add(id);
        for (String target : next.getOrDefault(id, List.of())) {
            findCycle(target, next, path, done);
        }
        path.remove(path.size() - 1);
    }
}
