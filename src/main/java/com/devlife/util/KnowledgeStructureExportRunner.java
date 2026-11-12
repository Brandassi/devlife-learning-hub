package com.devlife.util;

import com.devlife.model.ConceptDto;
import com.devlife.model.CourseDto;
import com.devlife.model.GraphDto;
import com.devlife.model.KnowledgeAreaDto;
import com.devlife.model.KnowledgeConcept;
import com.devlife.model.LearningProgress;
import com.devlife.service.KnowledgeProgressResolver;
import com.devlife.service.KnowledgeStructureLoader;
import com.devlife.service.KnowledgeStructureMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

public class KnowledgeStructureExportRunner {

    private static final Path OUTPUT_DIR = Path.of("frontend", "src", "generated");
    private static final Path DEFAULT_PROGRESS_FILE = Path.of("data", "learning-progress.json");

    // Optional arguments: [0] knowledge structure JSON, [1] learning progress JSON,
    // [2] output directory.
    public static void main(String[] args) throws Exception {

        System.out.println("Current working directory: " + Path.of("").toAbsolutePath());

        Path input = args.length > 0
                ? Path.of(args[0])
                : KnowledgeStructureLoader.DEFAULT_FILE;

        Path progressFile = args.length > 1
                ? Path.of(args[1])
                : DEFAULT_PROGRESS_FILE;
        Path outputDir = args.length > 2
                ? Path.of(args[2])
                : OUTPUT_DIR;

        List<KnowledgeConcept> knowledge = new KnowledgeStructureLoader().load(input);
        LearningProgressConfig progressConfig = loadProgressConfig(progressFile);
        LearningProgress progress = new KnowledgeProgressResolver()
                .resolve(knowledge, progressConfig.completedConceptIds());

        KnowledgeStructureMapper mapper = new KnowledgeStructureMapper();

        List<CourseDto> courses = mapper.toCourses(progress);
        List<KnowledgeAreaDto> areas = mapper.toKnowledgeAreas(knowledge, progress);
        List<ConceptDto> concepts = mapper.toConcepts(knowledge, progress);
        GraphDto graph = mapper.toGraph(knowledge);

        // The DTOs have no accessors, so the export uses the field-based
        // mapper that built them.
        ObjectMapper writer = mapper.dtoMapper()
                .copy()
                .enable(SerializationFeature.INDENT_OUTPUT);

        write(writer, courses, outputDir.resolve("courses.json"));
        write(writer, areas, outputDir.resolve("knowledgeAreas.json"));
        write(writer, concepts, outputDir.resolve("concepts.json"));
        write(writer, graph, outputDir.resolve("graph.json"));

        System.out.println("Exported " + concepts.size() + " concepts and "
                + areas.size() + " areas to " + outputDir.toAbsolutePath());
        System.out.println("Progress: " + progress.completed() + "/" + progress.total()
                + " completed · current: " + progress.currentConceptId()
                + " · next: " + progress.nextConceptId());
    }

    private static LearningProgressConfig loadProgressConfig(Path progressFile) throws IOException {
        if (!Files.isRegularFile(progressFile)) {
            throw new IOException("Learning progress JSON not found: " + progressFile);
        }

        LearningProgressConfig config = new ObjectMapper()
                .readValue(progressFile.toFile(), LearningProgressConfig.class);
        if (config == null || config.completedConceptIds() == null) {
            throw new IOException(
                    "Learning progress JSON must define 'completedConceptIds': " + progressFile);
        }
        return config;
    }

    private static void write(ObjectMapper writer, Object data, Path file) throws Exception {
        Files.createDirectories(file.getParent());
        writer.writeValue(file.toFile(), data);
    }

    private record LearningProgressConfig(List<String> completedConceptIds) {
    }
}
