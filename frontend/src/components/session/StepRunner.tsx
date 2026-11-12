import { useMemo } from "react";
import { getExerciseById } from "../../services/exerciseService";
import { getResourceByConceptId } from "../../services/resourceService";
import { planReviewSession } from "../../services/reviewSessionService";
import type { SessionStep } from "../../types/GuidedSession";
import type { Exercise } from "../../types/Exercise";
import ExerciseCard from "../practice/ExerciseCard";
import LearningResourceCard from "../knowledge/LearningResourceCard";
import ReviewSession from "../review/ReviewSession";

// Where a step is done: the app's own review session, exercise cards and lesson
// video, embedded, so the learner never leaves the session. Each of them
// records its results in the services as usual; the session only measures them.

function ReviewRunner({ step }: { step: SessionStep }) {
  const { conceptId } = step.action;
  // Planned once for the step: the queue changes while a review runs.
  const plan = useMemo(
    () => planReviewSession(conceptId),
    // A new step plans a new review.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step.id],
  );

  if (plan.length === 0) {
    return <p className="study-section__empty">Este conceito ainda não tem perguntas de revisão.</p>;
  }

  return <ReviewSession key={step.id} plan={plan} embedded onRestart={() => undefined} />;
}

function PracticeRunner({ step }: { step: SessionStep }) {
  const ids = step.baseline?.exerciseIds ?? [];
  const exercises = useMemo(
    () =>
      ids.flatMap((id): Exercise[] => {
        const exercise = getExerciseById(id);

        return exercise === null ? [] : [exercise];
      }),
    // The exercises of a step are fixed when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step.id],
  );

  return (
    <div className="exercise-list">
      {exercises.map((exercise, index) => (
        <ExerciseCard key={exercise.id} exercise={exercise} index={index} />
      ))}
    </div>
  );
}

function LessonRunner({ step }: { step: SessionStep }) {
  const { conceptId, title } = step.action;

  return (
    <LearningResourceCard
      conceptId={conceptId}
      title={title}
      resource={getResourceByConceptId(conceptId)}
      showDetails={false}
    />
  );
}

export default function StepRunner({ step }: { step: SessionStep }) {
  switch (step.action.kind) {
    case "review":
      return <ReviewRunner step={step} />;
    case "practice":
      return <PracticeRunner step={step} />;
    case "lesson":
      return <LessonRunner step={step} />;
  }
}
