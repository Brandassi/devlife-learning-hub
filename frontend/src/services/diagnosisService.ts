import type { ConceptEvidence, LearningDiagnosis } from "../types/Diagnosis";
import { getExercisesByConceptId } from "./exerciseService";
import { concepts, knowledgeAreas } from "./generatedData";
import { buildLearningDiagnosis } from "./diagnosisEngine";
import { getConceptMastery } from "./masteryService";
import { getConceptPracticeStats, getExerciseResult } from "./practiceService";
import { getConceptReview } from "./reviewService";

// Why a learner is stuck, from evidence the other services already hold: the
// exercises attempted (practice), the reviews finished and the review score
// (review), mastery and the status of the lesson. It owns nothing and stores
// nothing; diagnosisEngine decides what the evidence means.

function gather(): ConceptEvidence[] {
  const areaTitle = new Map(knowledgeAreas.map((area) => [area.id, area.title]));

  return concepts.map((concept): ConceptEvidence => {
    const stats = getConceptPracticeStats(concept.id);
    const review = getConceptReview(concept.id);
    const mastery = getConceptMastery(concept.id);
    let attempts = 0;
    let persistent = 0;

    for (const { id } of getExercisesByConceptId(concept.id)) {
      const result = getExerciseResult(id);

      if (result) {
        attempts += result.attempts;
        persistent += !result.correct && result.attempts > 1 ? 1 : 0;
      }
    }

    return {
      conceptId: concept.id,
      title: concept.title,
      areaId: concept.areaId,
      areaTitle: areaTitle.get(concept.areaId) ?? concept.areaId,
      videoCompleted: review.videoCompleted,
      totalExercises: stats.totalExercises,
      answered: stats.completedExercises,
      correct: stats.correctAnswers,
      wrong: stats.completedExercises - stats.correctAnswers,
      attempts,
      persistent,
      accuracy:
        stats.completedExercises === 0
          ? null
          : Math.round((stats.correctAnswers / stats.completedExercises) * 100),
      reviewCount: review.reviewCount,
      reviewPassed: review.successfulReviews,
      reviewFailed: review.failedReviews,
      lastReviewFailed: review.history.at(-1)?.outcome === "failed",
      needsReview: review.videoCompleted && review.needsReview,
      reviewPriority: review.videoCompleted && review.needsReview ? review.priority : null,
      reviewScore: Math.round(review.score),
      reviewReasons: review.reasons,
      mastery: mastery.percentage,
      masteryStatus: mastery.status,
    };
  });
}

export function getLearningDiagnosis(): LearningDiagnosis {
  return buildLearningDiagnosis({ concepts: gather(), areas: knowledgeAreas });
}
