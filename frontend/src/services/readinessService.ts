import type { Concept } from "../types/Concept";
import type {
  ConceptReadiness,
  ReadinessBoard,
  ReadinessPrerequisite,
} from "../types/Readiness";
import { isLearned } from "../utils/status";
import { concepts as pathConcepts, prerequisiteEdges } from "./generatedData";
import { getKnowledgeSnapshot } from "./knowledgeService";
import { assessReadiness, buildPrerequisiteMap, buildReadinessBoard } from "./readinessEngine";

// Whether a concept can be studied now. It owns nothing: the prerequisites come
// from the generated graph (the same ones the concept path shows), what the
// learner completed from the knowledge service (progress plus review), and
// readinessEngine decides what they mean. Related links do not count.

// The graph never changes with progress, so the prerequisites are resolved once.
const prerequisiteIds = buildPrerequisiteMap(
  pathConcepts.map((concept) => concept.id),
  prerequisiteEdges,
);

interface Lookup {
  concepts: Concept[];
  conceptById: Map<string, Concept>;
  areaTitleById: Map<string, string>;
}

function createLookup(): Lookup {
  const { concepts, knowledgeAreas } = getKnowledgeSnapshot();

  return {
    concepts,
    conceptById: new Map(concepts.map((concept) => [concept.id, concept])),
    areaTitleById: new Map(knowledgeAreas.map((area) => [area.id, area.title])),
  };
}

function toReadiness(concept: Concept, lookup: Lookup): ConceptReadiness {
  const prerequisites = (prerequisiteIds.get(concept.id) ?? []).flatMap(
    (id): ReadinessPrerequisite[] => {
      const prerequisite = lookup.conceptById.get(id);

      return prerequisite
        ? [
            {
              id,
              title: prerequisite.title,
              areaId: prerequisite.areaId,
              areaTitle:
                lookup.areaTitleById.get(prerequisite.areaId) ?? prerequisite.areaId,
              status: prerequisite.status,
              completed: isLearned(prerequisite.status),
            },
          ]
        : [];
    },
  );
  const completed = prerequisites.filter((item) => item.completed).length;

  return {
    ...assessReadiness(prerequisites.length, completed),
    conceptId: concept.id,
    title: concept.title,
    areaId: concept.areaId,
    areaTitle: lookup.areaTitleById.get(concept.areaId) ?? concept.areaId,
    status: concept.status,
    learned: isLearned(concept.status),
    prerequisites,
  };
}

// The readiness of one concept; null for an unknown id.
export function getConceptReadiness(conceptId: string): ConceptReadiness | null {
  const lookup = createLookup();
  const concept = lookup.conceptById.get(conceptId);

  return concept ? toReadiness(concept, lookup) : null;
}

// What is left to study, by how close it is to being studied.
export function getReadinessBoard(): ReadinessBoard {
  const lookup = createLookup();

  return buildReadinessBoard(
    lookup.concepts.map((concept) => toReadiness(concept, lookup)),
  );
}
