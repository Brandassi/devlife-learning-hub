import type { StudyTimeline } from "../types/Timeline";
import { isLearned } from "../utils/status";
import { getAllExercises } from "./exerciseService";
import { concepts, knowledgeAreas } from "./generatedData";
import { getExerciseResult } from "./practiceService";
import { getProgressSnapshot, getVideoProgress } from "./progressService";
import { getResourceByConceptId } from "./resourceService";
import { getConceptReview } from "./reviewService";
import { buildStudyTimeline } from "./timelineEngine";
import { getXPHistory } from "./xpService";

// Learning history over time. It owns nothing and stores nothing: every event
// already carries its date in the service that produced it (the lesson dates in
// progress, the last attempt of each exercise in practice, the history of each
// concept in review, the XP of each day), and timelineEngine arranges them.

// "14:09" or "1:02:03" -> seconds.
function parseDuration(duration: string): number {
  return duration
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0);
}

export function getStudyTimeline(now: Date = new Date()): StudyTimeline {
  const { completedIds } = getProgressSnapshot();
  const completions: { conceptId: string; at: string }[] = [];
  const starts: { conceptId: string; at: string }[] = [];
  const reviews: {
    conceptId: string;
    at: string;
    outcome: "passed" | "failed";
    correct: number;
    total: number;
  }[] = [];
  const lessonSeconds = new Map<string, number>();

  for (const { id } of concepts) {
    const record = getVideoProgress(id);

    if (record?.startedAt) {
      starts.push({ conceptId: id, at: record.startedAt });
    }

    if (record?.completedAt && isLearned(record.status)) {
      completions.push({ conceptId: id, at: record.completedAt });
    }

    lessonSeconds.set(id, parseDuration(getResourceByConceptId(id)?.duration ?? ""));

    for (const entry of getConceptReview(id).history) {
      reviews.push({
        conceptId: id,
        at: entry.at,
        outcome: entry.outcome,
        correct: entry.correct,
        total: entry.total,
      });
    }
  }

  const exercises = getAllExercises().flatMap((exercise) => {
    const result = getExerciseResult(exercise.id);

    return result
      ? [
          {
            conceptId: exercise.conceptId,
            at: result.lastAttemptAt,
            correct: result.correct,
          },
        ]
      : [];
  });

  return buildStudyTimeline({
    now,
    concepts,
    areas: knowledgeAreas,
    learnedIds: completedIds,
    completions,
    starts,
    exercises,
    reviews,
    xpDays: getXPHistory().days,
    lessonSeconds,
  });
}
