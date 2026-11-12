import type { SessionStep, StepBaseline, StepMeasure } from "../types/GuidedSession";
import type { PlanAction } from "../types/StudyPlan";
import { COMPLETION_THRESHOLD } from "../utils/status";
import { getConceptMastery } from "./masteryService";
import { getExerciseResult } from "./practiceService";
import { getVideoProgress } from "./progressService";
import { getConceptReview } from "./reviewService";
import { planReviewSession } from "./reviewSessionService";
import { getLessonMinutes, readPractice } from "./studyPlanService";

// What the guided session reads from the other services: where a step starts
// (its baseline) and what it has produced since (its measure). It owns nothing
// and stores nothing. The reviews, exercises and lessons are done through the
// app's own flows (review session, exercise card, lesson video), which record
// their results in the services already; a step is measured from those records.

const NO_PROGRESS: StepMeasure = {
  done: false,
  fraction: 0,
  reviewsCompleted: 0,
  exercisesAttempted: 0,
  exercisesTotal: 0,
  exercisesCorrect: 0,
  lessonGain: 0,
};

function nowIso(): string {
  return new Date().toISOString();
}

// Where a step starts, or null when there is nothing left to do (the learner
// did it since the plan was made).
export function baselineOf(action: PlanAction): StepBaseline | null {
  const base = {
    startedAtIso: nowIso(),
    reviewCount: 0,
    watchedPercent: 0,
    targetPercent: 0,
    exerciseIds: [] as string[],
  };

  switch (action.kind) {
    case "review":
      return planReviewSession(action.conceptId).length === 0
        ? null
        : { ...base, reviewCount: getConceptReview(action.conceptId).reviewCount };

    case "practice": {
      const exerciseIds = readPractice(action.conceptId).todo.map(({ id }) => id);

      return exerciseIds.length === 0 ? null : { ...base, exerciseIds };
    }

    case "lesson": {
      const watched = getVideoProgress(action.conceptId)?.watchedPercent ?? 0;
      const length = getLessonMinutes(action.conceptId);

      if (watched >= COMPLETION_THRESHOLD) {
        return null;
      }

      // A part of a lesson aims at that part; a whole one at the end.
      const target =
        action.partial && length > 0
          ? Math.min(COMPLETION_THRESHOLD, watched + (action.minutes / length) * 100)
          : COMPLETION_THRESHOLD;

      return { ...base, watchedPercent: watched, targetPercent: target };
    }
  }
}

// What a step has produced, against its baseline.
export function measureStep(step: SessionStep): StepMeasure {
  const { baseline, action } = step;

  if (baseline === null) {
    return NO_PROGRESS;
  }

  switch (action.kind) {
    case "review": {
      const completed = Math.max(0, getConceptReview(action.conceptId).reviewCount - baseline.reviewCount);

      return { ...NO_PROGRESS, done: completed > 0, fraction: completed > 0 ? 1 : 0, reviewsCompleted: completed };
    }

    case "practice": {
      const results = baseline.exerciseIds.map((id) => getExerciseResult(id));
      // Tried again during the step: an exercise already wrong has to be retried.
      const tried = results.filter((result) => result !== null && result.lastAttemptAt >= baseline.startedAtIso);
      const total = baseline.exerciseIds.length;

      return {
        ...NO_PROGRESS,
        done: total > 0 && tried.length === total,
        fraction: total === 0 ? 1 : tried.length / total,
        exercisesAttempted: tried.length,
        exercisesTotal: total,
        exercisesCorrect: tried.filter((result) => result?.correct).length,
      };
    }

    case "lesson": {
      const watched = getVideoProgress(action.conceptId)?.watchedPercent ?? baseline.watchedPercent;
      const span = Math.max(1, baseline.targetPercent - baseline.watchedPercent);
      const gain = Math.max(0, watched - baseline.watchedPercent);

      return {
        ...NO_PROGRESS,
        done: watched >= baseline.targetPercent - 0.01,
        fraction: Math.min(1, gain / span),
        lessonGain: Math.round(gain * 10) / 10,
      };
    }
  }
}

// The mastery of each concept now, from the mastery service.
export function masteryOf(conceptIds: readonly string[]): Record<string, number> {
  return Object.fromEntries(
    [...new Set(conceptIds)].map((id) => [id, getConceptMastery(id).percentage]),
  );
}
