import type { MistakeConceptInput, MistakeIntelligence } from "../types/Mistakes";
import { getConceptContent } from "./contentService";
import { getExercisesByConceptId } from "./exerciseService";
import { concepts, knowledgeAreas } from "./generatedData";
import { getConceptMastery } from "./masteryService";
import { buildMistakeIntelligence } from "./mistakeEngine";
import { getExerciseResult } from "./practiceService";
import { getConceptReview } from "./reviewService";

// What the learner struggles with, from data the other services already hold
// (and the persistence layer stores): the exercise attempts with their answers
// (practice), the finished reviews (review), mastery and the status of the
// lesson. It owns nothing and stores nothing; mistakeEngine decides what the
// evidence means.

function gather(): MistakeConceptInput[] {
  const areaTitle = new Map(knowledgeAreas.map((area) => [area.id, area.title]));

  return concepts.map((concept): MistakeConceptInput => {
    const review = getConceptReview(concept.id);
    const mastery = getConceptMastery(concept.id);

    return {
      conceptId: concept.id,
      title: concept.title,
      areaId: concept.areaId,
      areaTitle: areaTitle.get(concept.areaId) ?? concept.areaId,
      topics: getConceptContent(concept.id)?.topics ?? [],
      exercises: getExercisesByConceptId(concept.id).map((exercise) => ({
        exercise,
        result: getExerciseResult(exercise.id),
      })),
      reviews: review.history.map(({ outcome }) => ({ outcome })),
      reviewCount: review.reviewCount,
      reviewPassed: review.successfulReviews,
      reviewFailed: review.failedReviews,
      mastery: mastery.percentage,
      masteryStatus: mastery.status,
      videoCompleted: review.videoCompleted,
    };
  });
}

export function getMistakeIntelligence(): MistakeIntelligence {
  return buildMistakeIntelligence({ concepts: gather() });
}
