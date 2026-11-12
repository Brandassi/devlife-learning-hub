package com.devlife.service;

import com.devlife.model.KnowledgeConcept;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

public class KnowledgeStructureLoader {

    public static final Path DEFAULT_FILE = Path.of("data", "knowledge-structure.json");

    private final ObjectMapper mapper = new ObjectMapper();

    public List<KnowledgeConcept> load() throws IOException {
        return load(DEFAULT_FILE);
    }

    public List<KnowledgeConcept> load(Path file) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new IOException(
                    "Knowledge structure file not found: " + file.toAbsolutePath());
        }

        if (Files.size(file) == 0) {
            throw new IOException(
                    "Knowledge structure file is empty: " + file.toAbsolutePath());
        }

        List<KnowledgeConcept> concepts = mapper.readValue(
                file.toFile(),
                new TypeReference<List<KnowledgeConcept>>() {
                });

        for (int i = 0; i < concepts.size(); i++) {
            KnowledgeConcept concept = concepts.get(i);
            if (concept == null || concept.getConcept() == null || concept.getConcept().isBlank()) {
                throw new IOException(
                        "Invalid record at index " + i + " in " + file
                                + ": field 'concept' is required");
            }
        }

        return concepts;
    }
}
