import type { ConceptStatus } from "./Concept";
import type { ReviewPriority, ReviewReason } from "./Review";

// Language-neutral coach data; the wording lives in components/coach/coachText.ts.

// Order of the priority engine: the lower the rank, the more it matters.
export type CoachActionKind =
  | "urgent-review"
  | "in-progress-concept"
  | "next-concept"
  | "reinforce-concept";

export interface CoachAction {
  kind: CoachActionKind;
  rank: 1 | 2 | 3 | 4;
  conceptId: string;
  title: string;
  areaTitle: string;
  // Where the action leads: a review session or the concept page.
  opens: "review" | "concept";
  priority: ReviewPriority | null;
  reasons: ReviewReason[];
  // Review score (reviews), or mastery (a reinforcement without review).
  score: number | null;
  // How much of the lesson was watched, for an in-progress concept.
  watchedPercent: number | null;
  // Concepts waiting in the review queue.
  queueSize: number;
}

// A fact that explains a recommendation. `value` is the number the fact is
// about (a score, a percentage, a count of days or items).
export type CoachFactCode =
  | "review-score-urgent"
  | "review-score"
  | "days-without-review"
  | "never-reviewed"
  | "forgetting-risk"
  | "accuracy-drop"
  | "failed-review"
  | "review-pending"
  | "lesson-started"
  | "video-watched"
  | "exercises-remaining"
  | "exercises-done"
  | "no-urgent-review"
  | "no-lesson-started"
  | "path-next"
  | "no-prerequisites"
  | "prerequisites-done"
  | "prerequisites-pending"
  | "path-complete"
  | "lowest-mastery"
  | "weakest-concept"
  | "needs-reinforcement";

export interface CoachFact {
  code: CoachFactCode;
  value?: number;
}

// The recommendation together with the reasons it comes first.
export interface ExplainedCoachAction extends CoachAction {
  why: CoachFact[];
}

export type RouteRole = "completed" | "current" | "next";

export interface RouteStep {
  conceptId: string;
  title: string;
  areaTitle: string;
  status: ConceptStatus;
  role: RouteRole;
  // Prerequisites (graph relations) not learned yet, besides the current concept.
  unmetPrerequisites: number;
}

export interface LearningRoute {
  // The latest completed concepts of the path, oldest first.
  completed: RouteStep[];
  completedCount: number;
  current: RouteStep | null;
  next: RouteStep[];
  // Concepts still to learn, besides the current one and the ones listed.
  remainingCount: number;
  totalCount: number;
}

export interface WeeklyTargets {
  xp: number;
  reviews: number;
  concepts: number;
}

export interface WeekBaseline {
  // Monday of the week, local day "YYYY-MM-DD".
  weekStart: string;
  // Concepts already learned when the week was first seen.
  completedIds: string[];
  // Fixed for the whole week, so finishing work never shrinks the goal.
  targets: WeeklyTargets;
}

export interface WeeklyGoalItem {
  target: number;
  done: number;
  // 0-100, capped: doing more than the target is still 100.
  percent: number;
}

export interface WeeklyGoal {
  weekStart: string;
  weekEnd: string;
  // Days left in the week, today included.
  daysLeft: number;
  xp: WeeklyGoalItem;
  reviews: WeeklyGoalItem;
  concepts: WeeklyGoalItem;
  // Average of the items that have a target, 0-100.
  completionPercent: number;
  achieved: boolean;
}

export interface LearningCoach {
  action: ExplainedCoachAction | null;
  route: LearningRoute;
  weeklyGoal: WeeklyGoal;
}
