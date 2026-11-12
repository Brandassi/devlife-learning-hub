package com.devlife.service;

import com.devlife.model.KnowledgeConcept;
import com.devlife.model.LearningProgress;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Resolves the JSON-configured completed concept IDs against the knowledge structure.
 */
public class KnowledgeProgressResolver {

    public LearningProgress resolve(
            List<KnowledgeConcept> concepts,
            List<String> completedConceptIds) {
        Map<String, KnowledgeConcept> ordered = new LinkedHashMap<>();
        for (KnowledgeConcept concept : concepts) {
            ordered.putIfAbsent(KnowledgeStructureMapper.slug(concept.getConcept()), concept);
        }

        if (completedConceptIds == null) {
            throw new IllegalArgumentException("completedConceptIds must be provided");
        }

        Set<String> completedIds = new LinkedHashSet<>();
        for (String id : completedConceptIds) {
            if (id == null || !ordered.containsKey(id)) {
                throw new IllegalArgumentException(
                        "Completed concept ID is not in the knowledge structure: " + id);
            }
            if (!completedIds.add(id)) {
                throw new IllegalArgumentException("Duplicate completed concept ID: " + id);
            }
        }

        Map<String, String> statusById = new LinkedHashMap<>();
        String current = null;
        String next = null;
        int completed = 0;

        for (String id : ordered.keySet()) {
            if (completedIds.contains(id)) {
                statusById.put(id, LearningProgress.COMPLETED);
                completed++;
            } else if (current == null) {
                current = id;
                statusById.put(id, LearningProgress.CURRENT);
            } else {
                if (next == null) {
                    next = id;
                }
                statusById.put(id, LearningProgress.PENDING);
            }
        }

        if (current == null && !ordered.isEmpty()) {
            current = ordered.keySet().stream().reduce((first, last) -> last).orElse(null);
        }

        return new LearningProgress(statusById, current, next, completed, ordered.size());
    }
}
