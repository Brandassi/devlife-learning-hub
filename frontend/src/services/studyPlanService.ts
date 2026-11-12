import type { AnalyticsDashboard } from "../types/Analytics";
import type { Exercise } from "../types/Exercise";
import type { PlanConcept, StudyPlan } from "../types/StudyPlan";
import type { StudyTimeline } from "../types/Timeline";
import { parseLocalDay, toLocalDay } from "../utils/localDay";
import { getAnalyticsDashboard } from "./analyticsService";
import { getLearningDiagnosis } from "./diagnosisService";
import { getExercisesByConceptId } from "./exerciseService";
import { concepts, knowledgeAreas } from "./generatedData";
import { getConceptMastery, getMasteryGap } from "./masteryService";
import { getMistakeIntelligence } from "./mistakeService";
import { getExerciseResult } from "./practiceService";
import { getProgressSnapshot, getVideoProgress } from "./progressService";
import { getResourceByConceptId } from "./resourceService";
import { getConceptReview, getReviewQuestions } from "./reviewService";
import { buildStudyPlan } from "./studyPlanEngine";
import { getStudyTimeline } from "./timelineService";

// The study plan of the learner now, from what the other services already hold:
// the review queue and the review of each concept (review), mastery and its gap
// (mastery), the diagnosis (weak areas), Mistake Intelligence (topics missed),
// the lessons and the status of each concept (progress) and the recent
// activity (timeline). It reads only: it owns nothing and stores nothing, so
// nothing changes in the browser's storage or in MySQL. studyPlanEngine decides
// what the evidence means.

// "20:52" or "1:02:03" -> minutes.
function parseMinutes(duration: string): number {
  const seconds = duration
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0);

  return seconds / 60;
}

// What is left to practice in a concept: the exercises answered wrong and the
// ones never answered. The plan and the guided session share this definition,
// so a session does exactly what the plan selected.
export function readPractice(conceptId: string): {
  total: number;
  answered: number;
  wrong: number;
  attempts: number;
  persistent: number;
  todo: Exercise[];
} {
  const exercises = getExercisesByConceptId(conceptId);
  const todo: Exercise[] = [];
  let answered = 0;
  let wrong = 0;
  let attempts = 0;
  let persistent = 0;

  for (const exercise of exercises) {
    const result = getExerciseResult(exercise.id);

    if (result === null) {
      todo.push(exercise);
      continue;
    }

    answered += 1;
    attempts += result.attempts;

    if (!result.correct) {
      wrong += 1;
      persistent += result.attempts > 1 ? 1 : 0;
      todo.push(exercise);
    }
  }

  return { total: exercises.length, answered, wrong, attempts, persistent, todo };
}

// Length of the lesson of a concept, in minutes; 0 when unknown.
export function getLessonMinutes(conceptId: string): number {
  return parseMinutes(getResourceByConceptId(conceptId)?.duration ?? "");
}

function daysSinceLastActivity(timeline: StudyTimeline, now: Date): number | null {
  const last = [...timeline.daily].reverse().find((day) => day.total > 0);

  if (!last) {
    return null;
  }

  const today = parseLocalDay(toLocalDay(now)).getTime();

  return Math.max(0, Math.round((today - parseLocalDay(last.date).getTime()) / 86_400_000));
}

// The dashboard is only read for the lesson to start next; a page that already
// has it passes it, so nothing is calculated twice.
export function getStudyPlan(
  now: Date = new Date(),
  dashboard: AnalyticsDashboard = getAnalyticsDashboard(),
): StudyPlan {
  const nowMs = now.getTime();
  const areaTitle = new Map(knowledgeAreas.map((area) => [area.id, area.title]));
  const statusById = getProgressSnapshot().statusById;
  const weakConcepts = new Map(
    getMistakeIntelligence().weakConcepts.map((weak) => [weak.conceptId, weak]),
  );
  const timeline = getStudyTimeline(now);

  const planConcepts = concepts.map((concept, order): PlanConcept => {
    const review = getConceptReview(concept.id, nowMs);
    const mastery = getConceptMastery(concept.id);
    const gap = getMasteryGap(concept.id);
    const weak = weakConcepts.get(concept.id);
    const practice = readPractice(concept.id);

    return {
      conceptId: concept.id,
      title: concept.title,
      areaId: concept.areaId,
      areaTitle: areaTitle.get(concept.areaId) ?? concept.areaId,
      order,
      status: statusById.get(concept.id) ?? "NOT_STARTED",
      videoCompleted: review.videoCompleted,
      watchedPercent: getVideoProgress(concept.id)?.watchedPercent ?? 0,
      lessonMinutes: getLessonMinutes(concept.id),
      mastery: mastery.percentage,
      masteryStatus: mastery.status,
      masteryTarget: gap.target,
      gain: { video: gap.videoPoints, practice: gap.practicePoints, review: gap.reviewPoints },
      review: {
        reviewable: review.reviewable,
        needsReview: review.needsReview,
        priority: review.priority,
        score: review.score,
        reasons: review.reasons,
        count: review.reviewCount,
        failed: review.failedReviews,
        lastFailed: review.history.at(-1)?.outcome === "failed",
        lastReviewedAt:
          review.lastReviewedAt === null ? null : Date.parse(review.lastReviewedAt),
        questionTypes: getReviewQuestions(concept.id).map(({ type }) => type),
      },
      practice: {
        total: practice.total,
        answered: practice.answered,
        wrong: practice.wrong,
        attempts: practice.attempts,
        persistent: practice.persistent,
        accuracy:
          practice.answered === 0
            ? null
            : Math.round(((practice.answered - practice.wrong) / practice.answered) * 100),
        todoTypes: practice.todo.map(({ type }) => type),
      },
      difficulties: (weak?.difficulties ?? [])
        .filter((item) => item.source === "topic")
        .map((item) => item.text),
      mistakeSignals: weak?.signals ?? [],
    };
  });

  const next = dashboard.insights.nextConcept;

  return buildStudyPlan({
    nowMs,
    concepts: planConcepts,
    weakAreas: getLearningDiagnosis().weakAreas.map(({ areaId, title, score }) => ({
      areaId,
      title,
      score,
    })),
    nextConceptId: next?.kind === "start" ? next.conceptId : null,
    activity: {
      activeDays7: timeline.velocity.last7.activeDays,
      conceptsLast7: timeline.velocity.last7.concepts,
      conceptsLast30: timeline.velocity.last30.concepts,
      daysSinceActivity: daysSinceLastActivity(timeline, now),
    },
  });
}
