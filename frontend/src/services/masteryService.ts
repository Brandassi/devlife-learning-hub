import type {
  ConceptMastery,
  MasteryGap,
  MasterySummary,
} from "../types/Mastery";
import { getConceptPracticeStats } from "./practiceService";
import { concepts as generatedConcepts } from "./generatedData";
import { getVideoProgress } from "./progressService";
import { getConceptReview } from "./reviewService";
import { getVideoUrl } from "./videoService";
import { getConceptXP } from "./xpService";

// Mastery is derived from the existing persisted progress, practice, and
// review stores, so it remains consistent without a second copy of state.
const MASTERED_THRESHOLD = 80;
const MIN_PRACTICE_ACCURACY = 80;
const MIN_REVIEW_SUCCESS_RATE = 60;

const MASTERY_WEIGHTS = {
  video: 30,
  practice: 50,
  review: 20,
} as const;

export function getConceptMastery(conceptId: string): ConceptMastery {
  const practice = getConceptPracticeStats(conceptId);
  const review = getConceptReview(conceptId);
  const videoProgress = getVideoProgress(conceptId);
  const videoCompleted =
    videoProgress?.status === "COMPLETED" ||
    videoProgress?.status === "REVIEW_NEEDED";
  const hasVideo = getVideoUrl(conceptId) !== null;
  const practiceAccuracy =
    practice.totalExercises === 0
      ? null
      : (practice.correctAnswers / practice.totalExercises) * 100;
  const reviewSuccessRate =
    review.reviewCount === 0
      ? null
      : (review.successfulReviews / review.reviewCount) * 100;

  const weightedScore =
    MASTERY_WEIGHTS.video *
      (hasVideo && videoCompleted ? 1 : 0) +
    MASTERY_WEIGHTS.practice *
      (practiceAccuracy === null ? 0 : practiceAccuracy / 100) +
    MASTERY_WEIGHTS.review *
      (reviewSuccessRate === null ? 0 : reviewSuccessRate / 100);
  const percentage = Math.round(weightedScore);
  const xp = getConceptXP(conceptId);
  const hasActivity =
    videoProgress !== null ||
    practice.lastPracticedAt !== null ||
    review.reviewCount > 0;
  const mastered =
    percentage >= MASTERED_THRESHOLD &&
    (!hasVideo || videoCompleted) &&
    (practiceAccuracy === null ||
      practiceAccuracy >= MIN_PRACTICE_ACCURACY) &&
    (reviewSuccessRate === null ||
      reviewSuccessRate >= MIN_REVIEW_SUCCESS_RATE);

  return {
    conceptId,
    percentage,
    status: !hasActivity
      ? "NOT_STARTED"
      : mastered
        ? "MASTERED"
        : "IN_PROGRESS",
    videoCompleted,
    practiceCorrect: practice.correctAnswers,
    practiceTotal: practice.totalExercises,
    reviewPassed: review.successfulReviews,
    reviewTotal: review.reviewCount,
    xpEarned: xp.earned,
    xpAvailable: xp.available,
  };
}

// How far a concept is from mastery and which components can still close the
// distance. It reads getConceptMastery, so the model keeps a single definition.
export function getMasteryGap(conceptId: string): MasteryGap {
  const mastery = getConceptMastery(conceptId);
  const practice = getConceptPracticeStats(conceptId);
  const hasVideo = getVideoUrl(conceptId) !== null;

  return {
    conceptId,
    percentage: mastery.percentage,
    target: MASTERED_THRESHOLD,
    status: mastery.status,
    videoCompleted: mastery.videoCompleted,
    videoPoints:
      hasVideo && !mastery.videoCompleted ? MASTERY_WEIGHTS.video : 0,
    practicePoints:
      practice.totalExercises === 0
        ? 0
        : Math.round(
            (MASTERY_WEIGHTS.practice *
              (practice.totalExercises - practice.correctAnswers)) /
              practice.totalExercises,
          ),
    reviewPoints:
      mastery.reviewTotal === 0
        ? MASTERY_WEIGHTS.review
        : Math.round(
            MASTERY_WEIGHTS.review *
              (1 - mastery.reviewPassed / mastery.reviewTotal),
          ),
    unanswered: practice.totalExercises - practice.completedExercises,
    incorrect: practice.completedExercises - practice.correctAnswers,
  };
}

export function getMasterySummary(areaId?: string): MasterySummary {
  const scopedConcepts = generatedConcepts.filter(
    (concept) => areaId === undefined || concept.areaId === areaId,
  );

  if (scopedConcepts.length === 0) {
    return { totalConcepts: 0, masteredConcepts: 0, averageMastery: 0 };
  }

  let totalMastery = 0;
  let masteredConcepts = 0;

  for (const { id } of scopedConcepts) {
    const mastery = getConceptMastery(id);
    totalMastery += mastery.percentage;

    if (mastery.status === "MASTERED") {
      masteredConcepts += 1;
    }
  }

  return {
    totalConcepts: scopedConcepts.length,
    masteredConcepts,
    averageMastery: Math.round(totalMastery / scopedConcepts.length),
  };
}
