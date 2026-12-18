import type { Concept, ConceptStatus } from "../types/Concept";
import type { JourneyArea, JourneyConcept, JourneyCounts, JourneyState } from "../types/Journey";
import type { KnowledgeArea } from "../types/KnowledgeArea";
import type { MasteryStatus } from "../types/Mastery";
import { isLearned } from "../utils/status";

export type JourneyStatusFilter = "ALL" | ConceptStatus;

export function filterJourneyConcepts(
  concepts: readonly Concept[],
  moduleId: string | null,
  status: JourneyStatusFilter,
): Concept[] {
  return concepts.filter(
    (concept) =>
      (moduleId === null || concept.areaId === moduleId) &&
      (status === "ALL" || concept.status === status),
  );
}

// The journey's decisions, as pure functions. They only arrange what the
// progress, mastery and knowledge services already measured: the status of a
// concept still comes from progressService (and the review engine), and
// "mastered" from masteryService.

// The state of a concept in the journey. Progress decides first (the video
// makes a concept learned); mastery then tells a learned concept apart.
export function classifyConcept(
  status: ConceptStatus,
  mastery: MasteryStatus | null,
): JourneyState {
  if (isLearned(status)) {
    return mastery === "MASTERED" ? "mastered" : "completed";
  }

  return status === "IN_PROGRESS" ? "in-progress" : "not-started";
}

export function countStates(states: readonly JourneyState[]): JourneyCounts {
  const counts: JourneyCounts = {
    completed: 0,
    inProgress: 0,
    mastered: 0,
    remaining: 0,
  };

  for (const state of states) {
    if (state === "not-started") {
      counts.remaining += 1;
    } else if (state === "in-progress") {
      counts.inProgress += 1;
    } else {
      counts.completed += 1;

      if (state === "mastered") {
        counts.mastered += 1;
      }
    }
  }

  return counts;
}

// The roadmap: one group per area, in the order of the areas, with the concepts
// in learning-path order (the order of `concepts`).
export function groupByArea({
  concepts,
  areas,
  masteredIds,
  focusId,
}: {
  concepts: readonly Concept[];
  areas: readonly KnowledgeArea[];
  masteredIds: ReadonlySet<string>;
  focusId: string | null;
}): JourneyArea[] {
  return areas.flatMap((area): JourneyArea[] => {
    const items = concepts
      .filter((concept) => concept.areaId === area.id)
      .map(
        (concept): JourneyConcept => ({
          id: concept.id,
          title: concept.title,
          state: classifyConcept(
            concept.status,
            masteredIds.has(concept.id) ? "MASTERED" : null,
          ),
        }),
      );

    if (items.length === 0) {
      return [];
    }

    return [
      {
        id: area.id,
        title: area.title,
        concepts: items,
        counts: countStates(items.map((item) => item.state)),
        percent: area.progress,
        hasFocus: items.some((item) => item.id === focusId),
      },
    ];
  });
}
