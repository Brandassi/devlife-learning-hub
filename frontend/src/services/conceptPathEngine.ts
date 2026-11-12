import type { ConceptDetail, ConceptLink } from "../types/Concept";
import type { ConceptPath, PathConcept } from "../types/ConceptPath";
import type { JourneyState } from "../types/Journey";
import { sortByStudyPriority } from "../utils/learningPath";

// The concept page's path, as a pure function. The relations are the ones the
// knowledge service already resolved for the concept (`relations`, `context`);
// nothing is read from the graph here. The state of each concept uses the
// journey's classification, so the path reads like the roadmap.

export interface PathInput {
  concept: Pick<ConceptDetail, "id" | "title" | "status" | "area" | "relations">;
  // The state of a related concept (progress, plus mastery for learned ones).
  stateOf: (concept: Pick<ConceptLink, "id" | "status">) => JourneyState;
  recommendedId: string | null;
}

export function buildConceptPath({ concept, stateOf, recommendedId }: PathInput): ConceptPath {
  const toPath = (
    item: Pick<ConceptLink, "id" | "title" | "status"> & { area: { id: string; title: string } },
  ): PathConcept => ({
    id: item.id,
    title: item.title,
    areaId: item.area.id,
    areaTitle: item.area.title,
    state: stateOf(item),
    reviewDue: item.status === "REVIEW_NEEDED",
    crossArea: item.area.id !== concept.area.id,
    recommended: item.id === recommendedId,
  });

  // Not-started and in-progress concepts first: they are what is left to act on.
  // Only prerequisites make a path; the see-also links are counted apart.
  const prerequisites = sortByStudyPriority(concept.relations.before).map(toPath);
  const unlocked = sortByStudyPriority(concept.relations.after).map(toPath);
  const { related } = concept.relations;

  return {
    current: toPath(concept),
    prerequisites,
    unlocked,
    insights: {
      prerequisites: prerequisites.length,
      prerequisitesDone: prerequisites.filter(
        ({ state }) => state === "completed" || state === "mastered",
      ).length,
      dependents: unlocked.length,
      related: related.length,
      relatedAreas: new Set(
        related
          .filter((item) => item.area.id !== concept.area.id)
          .map((item) => item.area.id),
      ).size,
    },
  };
}
