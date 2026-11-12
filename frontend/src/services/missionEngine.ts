import type { CoachAction } from "../types/Coach";
import type { MasteryGap } from "../types/Mastery";
import type {
  MasteryStep,
  MissionGoal,
  MissionPlan,
  MissionPlanItem,
  MissionProgress,
  MissionProgressUnit,
  MissionReward,
} from "../types/Missions";
import type { ReviewQueueItem } from "../types/Review";

// The daily missions' decisions, as pure functions: they only interpret what the
// coach, review, mastery and XP engines already measured. services/
// missionService.ts gathers those inputs and keeps the day's plan.

// Share of a lesson to watch for "start the next concept" to count as done.
export const START_LESSON_PERCENT = 25;

// What the missions need to know about one concept, already reduced to numbers.
export interface ConceptWork {
  hasVideo: boolean;
  videoCompleted: boolean;
  // 0-100.
  watchedPercent: number;
  totalExercises: number;
  answeredExercises: number;
  reviewable: boolean;
  reviewedToday: boolean;
  interactedToday: boolean;
}

export type MasteryCandidate = MasteryGap & { reviewable: boolean };

// Main mission ----------------------------------------------------------------

// The coach's recommendation, as the work that carries it out. The coach keeps
// the priority (urgent review > lesson in progress > next concept >
// reinforcement); the mission only picks the concrete task:
//   urgent review       complete the review
//   lesson in progress  watch the rest of the video
//   next concept        watch the first quarter of the video
//   reinforcement       the due review, else the exercises left, else a review
// A concept without a video falls back to its exercises, then to a revisit.
export function chooseMainGoal(
  action: CoachAction,
  work: ConceptWork,
): MissionGoal {
  const exercisesLeft = work.totalExercises - work.answeredExercises > 0;
  const withoutVideo = (): MissionGoal =>
    exercisesLeft ? "answer-exercises" : "revisit-lesson";

  switch (action.kind) {
    case "urgent-review":
      return "complete-review";
    case "in-progress-concept":
      return work.hasVideo && !work.videoCompleted
        ? "finish-lesson"
        : withoutVideo();
    case "next-concept":
      return work.hasVideo ? "start-lesson" : withoutVideo();
    case "reinforce-concept":
      if (action.opens === "review") {
        return "complete-review";
      }

      if (exercisesLeft) {
        return "answer-exercises";
      }

      return work.reviewable ? "complete-review" : "revisit-lesson";
  }
}

// Mastery mission --------------------------------------------------------------

// The work that closes the distance to mastery, by the weight each part has in
// the mastery model: exercises first, then the video, then a review.
export function pickMasteryStep(
  gap: Pick<MasteryGap, "unanswered" | "incorrect" | "videoPoints" | "reviewPoints" | "videoCompleted">,
  reviewable: boolean,
): MasteryStep | null {
  if (gap.unanswered + gap.incorrect > 0) {
    return "exercises";
  }

  if (gap.videoPoints > 0) {
    return "video";
  }

  if (gap.reviewPoints > 0 && reviewable && gap.videoCompleted) {
    return "review";
  }

  return null;
}

// The started concept closest to the mastery threshold that still has work
// to do. A concept already above it but blocked by a weak part is the closest.
export function chooseMasteryCandidate(
  candidates: MasteryCandidate[],
  excludedIds: ReadonlySet<string>,
): MasteryCandidate | null {
  const distance = (gap: MasteryGap) => Math.max(gap.target - gap.percentage, 0);

  return (
    candidates
      .map((candidate, order) => ({ candidate, order }))
      .filter(
        ({ candidate }) =>
          candidate.status === "IN_PROGRESS" &&
          !excludedIds.has(candidate.conceptId) &&
          pickMasteryStep(candidate, candidate.reviewable) !== null,
      )
      .sort(
        (a, b) =>
          distance(a.candidate) - distance(b.candidate) ||
          b.candidate.percentage - a.candidate.percentage ||
          a.order - b.order,
      )[0]?.candidate ?? null
  );
}

// Planning ---------------------------------------------------------------------

export interface PlanInput {
  action: CoachAction | null;
  workOf: (conceptId: string) => ConceptWork;
  reviewQueue: ReviewQueueItem[];
  // Evaluated only when the mastery mission is still to be chosen.
  masteryCandidates: () => MasteryCandidate[];
  // Start of the local day, in ms.
  dayStartMs: number;
}

// Fills the missions the day does not have yet. A mission already in the plan
// is never replaced: the day's commitments stay, even when the coach moves on
// after the learner completes them.
//   main     the coach's primary action
//   review   the review queue's first concept other than the main mission's
//   mastery  the started concept closest to mastery, in neither of the others
export function planMissions(
  input: PlanInput,
  current: MissionPlan,
): MissionPlan {
  const plan: MissionPlan = { ...current };
  const used = (): Set<string> =>
    new Set(
      [plan.main, plan.review, plan.mastery].flatMap((item) =>
        item ? [item.conceptId] : [],
      ),
    );

  if (!plan.main && input.action) {
    plan.main = {
      type: "main",
      goal: chooseMainGoal(input.action, input.workOf(input.action.conceptId)),
      conceptId: input.action.conceptId,
      action: input.action,
    };
  }

  if (!plan.review) {
    const taken = used();
    const next = input.reviewQueue.find(
      (item) =>
        !taken.has(item.conceptId) &&
        !(
          item.lastReviewedAt !== null &&
          Date.parse(item.lastReviewedAt) >= input.dayStartMs
        ),
    );

    if (next) {
      plan.review = {
        type: "review",
        goal: "complete-review",
        conceptId: next.conceptId,
      };
    }
  }

  if (!plan.mastery) {
    const candidate = chooseMasteryCandidate(input.masteryCandidates(), used());

    if (candidate) {
      plan.mastery = {
        type: "mastery",
        goal: "reach-mastery",
        conceptId: candidate.conceptId,
      };
    }
  }

  return plan;
}

// Evaluation ---------------------------------------------------------------------

function progressOf(
  done: number,
  total: number,
  unit: MissionProgressUnit,
  cap = 100,
): MissionProgress {
  return {
    done,
    total,
    percent:
      total <= 0 ? 0 : Math.min(cap, Math.round((done / total) * 100)),
    unit,
  };
}

export interface MissionEvaluation {
  completed: boolean;
  progress: MissionProgress;
  // Exercises still to do, or the percentage of the lesson still to watch.
  remaining: number;
  step: MasteryStep | null;
}

export function evaluateMission(
  item: MissionPlanItem,
  work: ConceptWork,
  gap: MasteryGap & { reviewable?: boolean },
): MissionEvaluation {
  const exercisesLeft = work.totalExercises - work.answeredExercises;

  switch (item.goal) {
    case "complete-review":
      return {
        completed: work.reviewedToday,
        progress: progressOf(work.reviewedToday ? 1 : 0, 1, "reviews"),
        remaining: work.reviewedToday ? 0 : 1,
        step: null,
      };
    case "finish-lesson": {
      const watched = work.videoCompleted
        ? 100
        : Math.min(Math.round(work.watchedPercent), 99);

      return {
        completed: work.videoCompleted,
        progress: progressOf(watched, 100, "percent"),
        remaining: 100 - watched,
        step: null,
      };
    }
    case "start-lesson": {
      const watched = work.videoCompleted
        ? START_LESSON_PERCENT
        : Math.min(Math.round(work.watchedPercent), START_LESSON_PERCENT);

      return {
        completed: watched >= START_LESSON_PERCENT,
        progress: progressOf(watched, START_LESSON_PERCENT, "percent"),
        remaining: START_LESSON_PERCENT - watched,
        step: null,
      };
    }
    case "answer-exercises":
      return {
        completed: work.totalExercises > 0 && exercisesLeft <= 0,
        progress: progressOf(work.answeredExercises, work.totalExercises, "exercises"),
        remaining: Math.max(exercisesLeft, 0),
        step: null,
      };
    case "revisit-lesson":
      return {
        completed: work.interactedToday,
        progress: progressOf(work.interactedToday ? 1 : 0, 1, "steps"),
        remaining: work.interactedToday ? 0 : 1,
        step: null,
      };
    case "reach-mastery": {
      const completed = gap.status === "MASTERED";
      const step = pickMasteryStep(gap, gap.reviewable ?? work.reviewable);

      return {
        completed,
        // Not mastered yet, even when the number is: another part still blocks it.
        progress: progressOf(
          gap.percentage,
          gap.target,
          "mastery",
          completed ? 100 : 99,
        ),
        remaining: gap.unanswered > 0 ? gap.unanswered : gap.incorrect,
        step: completed ? null : step,
      };
    }
  }
}

// Rewards ------------------------------------------------------------------------

export function buildReward(
  goal: MissionGoal,
  step: MasteryStep | null,
  gap: MasteryGap,
  // XP of the concept's exercises not earned yet.
  xpRemaining: number,
): MissionReward {
  const none: MissionReward = {
    xp: 0,
    mastery: 0,
    retention: false,
    path: false,
    mastered: false,
  };
  const pending = gap.unanswered + gap.incorrect;

  switch (goal) {
    case "complete-review":
      return { ...none, mastery: gap.reviewPoints, retention: true };
    case "finish-lesson":
      return { ...none, mastery: gap.videoPoints, path: true };
    case "start-lesson":
      return { ...none, path: true };
    case "answer-exercises":
      return {
        ...none,
        xp: xpRemaining,
        mastery:
          pending === 0
            ? 0
            : Math.round((gap.practicePoints * gap.unanswered) / pending),
      };
    case "revisit-lesson":
      return { ...none, retention: true };
    case "reach-mastery":
      return {
        ...none,
        xp: step === "exercises" ? xpRemaining : 0,
        mastery: Math.max(gap.target - gap.percentage, 0),
        retention: step === "review",
        mastered: true,
      };
  }
}
