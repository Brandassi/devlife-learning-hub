import type { Exercise } from "../types/Exercise";
import type { ReviewSessionItem } from "../types/Review";
import { concepts as generatedConcepts } from "./generatedData";
import { getExerciseResult } from "./practiceService";
import {
  getConceptReview,
  getReviewQuestions,
  getReviewQueue,
} from "./reviewService";

const CONCEPTS_PER_SESSION = 3;
// Also the number of exercises that makes a concept fully covered.
export const QUESTIONS_PER_CONCEPT = 3;

// Extension point: which questions of a concept a session asks. Weakest first:
// the ones answered wrong, then the unanswered ones, then the ones answered
// longest ago. An adaptive review can replace this ordering.
function selectQuestions(conceptId: string): Exercise[] {
  const rank = (exercise: Exercise): [number, string] => {
    const result = getExerciseResult(exercise.id);

    if (!result) {
      return [1, ""];
    }

    return [result.correct ? 2 : 0, result.lastAttemptAt];
  };

  return [...getReviewQuestions(conceptId)]
    .sort((a, b) => {
      const [rankA, timeA] = rank(a);
      const [rankB, timeB] = rank(b);

      return rankA - rankB || timeA.localeCompare(timeB);
    })
    .slice(0, QUESTIONS_PER_CONCEPT);
}

const titleById = new Map(generatedConcepts.map((c) => [c.id, c.title]));

function toItem(conceptId: string, title: string): ReviewSessionItem | null {
  const questions = selectQuestions(conceptId);

  if (questions.length === 0) {
    return null;
  }

  return {
    conceptId,
    title,
    scoreBefore: getConceptReview(conceptId).score,
    questions,
  };
}

// A session reviews one concept (asked by the learner, due or not) or, without
// one, the top of the review queue. Planned once: it must not change while it
// runs.
export function planReviewSession(conceptId?: string): ReviewSessionItem[] {
  if (conceptId !== undefined) {
    const title = titleById.get(conceptId);
    const item = title === undefined ? null : toItem(conceptId, title);

    return item ? [item] : [];
  }

  return getReviewQueue(CONCEPTS_PER_SESSION).flatMap(
    ({ conceptId: id, title: queued }) => toItem(id, queued) ?? [],
  );
}
