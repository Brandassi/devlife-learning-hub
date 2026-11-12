import type { ConceptDetail } from "../types/Concept";
import type { ConceptPath } from "../types/ConceptPath";
import type { LearningCoach } from "../types/Coach";
import { isLearned } from "../utils/status";
import { buildConceptPath } from "./conceptPathEngine";
import { classifyConcept } from "./journeyEngine";
import { getConceptMastery } from "./masteryService";

// The path of a concept inside the knowledge network: what leads to it and what
// it opens. It owns nothing. The relations and their status come from the
// concept detail the knowledge service already built (so the graph logic stays
// there), "mastered" from the mastery service through the journey's
// classification, and the recommendation from the learning coach.
export function getConceptPath(
  concept: ConceptDetail,
  coach: LearningCoach,
): ConceptPath {
  return buildConceptPath({
    concept,
    // Only a learned concept can be mastered, so the others are not measured.
    stateOf: ({ id, status }) =>
      classifyConcept(
        status,
        isLearned(status) ? getConceptMastery(id).status : null,
      ),
    recommendedId: coach.action?.conceptId ?? null,
  });
}
