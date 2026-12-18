import type {
  AnalyticsDashboard,
  AreaPerformance,
  MasteryDistribution,
  PracticeTypeAccuracy,
  RankedConcept,
} from "../types/Analytics";
import type { ExerciseType } from "../types/Exercise";
import type { MasteryStatus } from "../types/Mastery";
import type { ConceptInsight } from "../types/Insights";
import type { LearningAnalytics } from "../types/Review";
import { getAllExercises } from "./exerciseService";
import { getConceptPracticeStats, getExerciseResult } from "./practiceService";
import {
  concepts as generatedConcepts,
  knowledgeAreas as generatedAreas,
} from "./generatedData";
import { buildLearningInsights } from "./insightsService";
import { getProgressSnapshot, getVideoProgress } from "./progressService";
import { getResourceByConceptId } from "./resourceService";
import { getConceptReview, getReviewQueue } from "./reviewService";
import { getConceptMastery, getMasterySummary } from "./masteryService";
import { getActiveCourseId } from "./courseService";

// Reusable learning metrics, computed from the other engines. Pass an area id
// to scope them to one knowledge area.

// "14:09" or "1:02:03" -> seconds.
function parseDuration(duration: string): number {
  return duration
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0);
}

// Videos watched before the app tracked time carry no duration: the lesson
// length is used for the ones completed.
function getSecondsStudied(conceptId: string): number {
  const progress = getVideoProgress(conceptId);

  if (!progress) {
    return 0;
  }

  if (progress.duration > 0) {
    return (progress.duration * progress.watchedPercent) / 100;
  }

  return progress.status === "COMPLETED"
    ? parseDuration(getResourceByConceptId(conceptId)?.duration ?? "")
    : 0;
}

export function getLearningAnalytics(areaId?: string): LearningAnalytics {
  const scoped = generatedConcepts.filter(
    (concept) => areaId === undefined || concept.areaId === areaId,
  );
  const mastery = getMasterySummary(areaId);

  let timeStudiedSeconds = 0;
  let videosCompleted = 0;
  let exercisesAnswered = 0;
  let exercisesCorrect = 0;
  let reviewsCompleted = 0;
  let successfulReviews = 0;
  let retentionSum = 0;
  let learned = 0;

  for (const { id } of scoped) {
    timeStudiedSeconds += getSecondsStudied(id);

    const practice = getConceptPracticeStats(id);

    exercisesAnswered += practice.completedExercises;
    exercisesCorrect += practice.correctAnswers;

    const review = getConceptReview(id);

    reviewsCompleted += review.reviewCount;
    successfulReviews += review.successfulReviews;

    if (getVideoProgress(id)?.status === "COMPLETED") {
      videosCompleted += 1;
      learned += 1;
      retentionSum += review.breakdown.retention;
    }
  }

  return {
    timeStudiedSeconds: Math.round(timeStudiedSeconds),
    videosCompleted,
    totalVideos: scoped.length,
    totalConcepts: scoped.length,
    averageMastery: mastery.averageMastery,
    masteredConcepts: mastery.masteredConcepts,
    exerciseAccuracy:
      exercisesAnswered === 0
        ? null
        : Math.round((exercisesCorrect / exercisesAnswered) * 100),
    exercisesAnswered,
    reviewsCompleted,
    reviewSuccessRate:
      reviewsCompleted === 0
        ? null
        : Math.round((successfulReviews / reviewsCompleted) * 100),
    conceptRetention:
      learned === 0 ? null : Math.round((retentionSum / learned) * 100),
  };
}

// Analytics dashboard -----------------------------------------------------------

const RANKING_SIZE = 5;
const MASTERY_BANDS = [
  { label: "0%", min: 0, max: 0 },
  { label: "1–29%", min: 1, max: 29 },
  { label: "30–59%", min: 30, max: 59 },
  { label: "60–79%", min: 60, max: 79 },
  { label: "80–100%", min: 80, max: 100 },
];

function toPercent(part: number, total: number): number | null {
  return total === 0 ? null : Math.round((part / total) * 100);
}

function buildPracticeByType(): PracticeTypeAccuracy[] {
  const byType = new Map<ExerciseType, { answered: number; correct: number }>();

  for (const exercise of getAllExercises()) {
    const entry = byType.get(exercise.type) ?? { answered: 0, correct: 0 };
    const result = getExerciseResult(exercise.id);

    if (result) {
      entry.answered += 1;
      entry.correct += result.correct ? 1 : 0;
    }

    byType.set(exercise.type, entry);
  }

  return [...byType].map(([type, { answered, correct }]) => ({
    type,
    answered,
    correct,
    accuracy: toPercent(correct, answered),
  }));
}

// The concept the learner is on: the one being watched, or the first of the
// path not completed yet.
function getCurrentConcept() {
  const { currentConceptId, statusById } = getProgressSnapshot();

  if (currentConceptId === null) {
    return null;
  }

  return {
    conceptId: currentConceptId,
    status: statusById.get(currentConceptId) ?? "NOT_STARTED",
    watchedPercent: getVideoProgress(currentConceptId)?.watchedPercent ?? 0,
  };
}

// Learning metrics, from a single pass over concepts and the existing engines.
export function getAnalyticsDashboard(
  courseId = getActiveCourseId(),
): AnalyticsDashboard {
  const progress = getProgressSnapshot();
  if (progress.courseId !== courseId) {
    throw new Error(`Progress belongs to course "${progress.courseId}", not "${courseId}".`);
  }

  const areaTitleById = new Map(generatedAreas.map((a) => [a.id, a.title]));
  const areaTotals = new Map<
    string,
    {
      concepts: number;
      mastered: number;
      masterySum: number;
      answered: number;
      correct: number;
      reviews: number;
      reviewsPassed: number;
    }
  >(
    generatedAreas.map((area) => [
      area.id,
      {
        concepts: 0,
        mastered: 0,
        masterySum: 0,
        answered: 0,
        correct: 0,
        reviews: 0,
        reviewsPassed: 0,
      },
    ]),
  );
  const byStatus: Record<MasteryStatus, number> = {
    NOT_STARTED: 0,
    IN_PROGRESS: 0,
    MASTERED: 0,
  };
  const bandCounts = MASTERY_BANDS.map(() => 0);
  const ranked: (RankedConcept & {
    order: number;
    practiceCorrect: number;
  })[] = [];
  const insightConcepts: ConceptInsight[] = [];

  generatedConcepts.forEach((concept, order) => {
    const mastery = getConceptMastery(concept.id);
    const practice = getConceptPracticeStats(concept.id);
    const totals = areaTotals.get(concept.areaId);

    byStatus[mastery.status] += 1;
    bandCounts[
      MASTERY_BANDS.findIndex(
        ({ min, max }) => mastery.percentage >= min && mastery.percentage <= max,
      )
    ] += 1;
    if (totals) {
      totals.concepts += 1;
      totals.mastered += mastery.status === "MASTERED" ? 1 : 0;
      totals.masterySum += mastery.percentage;
      totals.answered += practice.completedExercises;
      totals.correct += practice.correctAnswers;
      totals.reviews += mastery.reviewTotal;
      totals.reviewsPassed += mastery.reviewPassed;
    }

    const review = getConceptReview(concept.id);

    insightConcepts.push({
      conceptId: concept.id,
      areaId: concept.areaId,
      title: concept.title,
      areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
      percentage: mastery.percentage,
      status: mastery.status,
      practiceCorrect: mastery.practiceCorrect,
      practiceTotal: mastery.practiceTotal,
      reviewScore: review.tracking ? Math.round(review.score) : null,
    });

    ranked.push({
      conceptId: concept.id,
      title: concept.title,
      areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
      percentage: mastery.percentage,
      status: mastery.status,
      order,
      practiceCorrect: mastery.practiceCorrect,
    });
  });

  const toRef = ({
    conceptId,
    title,
    areaTitle,
    percentage,
    status,
  }: RankedConcept): RankedConcept => ({
    conceptId,
    title,
    areaTitle,
    percentage,
    status,
  });
  const mastery: MasteryDistribution = {
    total: generatedConcepts.length,
    byStatus,
    bands: MASTERY_BANDS.map(({ label }, index) => ({
      label,
      count: bandCounts[index],
    })),
  };
  const areas: AreaPerformance[] = generatedAreas.flatMap((area) => {
    const totals = areaTotals.get(area.id);

    if (!totals || totals.concepts === 0) {
      return [];
    }

    return [
      {
        areaId: area.id,
        title: area.title,
        totalConcepts: totals.concepts,
        masteredConcepts: totals.mastered,
        averageMastery: Math.round(totals.masterySum / totals.concepts),
        practiceAccuracy: toPercent(totals.correct, totals.answered),
        exercisesAnswered: totals.answered,
        reviewAccuracy: toPercent(totals.reviewsPassed, totals.reviews),
        reviewsCompleted: totals.reviews,
      },
    ];
  });

  return {
    courseId,
    overview: getLearningAnalytics(),
    mastery,
    areas,
    practiceByType: buildPracticeByType(),
    // Only concepts with some mastery can be "most mastered", and only
    // concepts already started can be "least mastered".
    mostMastered: ranked
      .filter((c) => c.percentage > 0)
      .sort(
        (a, b) =>
          b.percentage - a.percentage ||
          a.order - b.order,
      )
      .slice(0, RANKING_SIZE)
      .map(toRef),
    leastMastered: ranked
      .filter((c) => c.status !== "NOT_STARTED")
      .sort(
        (a, b) =>
          a.percentage - b.percentage ||
          a.practiceCorrect - b.practiceCorrect ||
          a.order - b.order,
      )
      .slice(0, RANKING_SIZE)
      .map(toRef),
    insights: buildLearningInsights({
      concepts: insightConcepts,
      areas,
      currentConcept: getCurrentConcept(),
      reviewQueue: getReviewQueue(),
    }),
  };
}
