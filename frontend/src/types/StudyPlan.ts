import type { ConceptStatus } from "./Concept";
import type { ExerciseType } from "./Exercise";
import type { MasteryStatus } from "./Mastery";
import type { ReviewPriority, ReviewReason } from "./Review";

// Language-neutral data of the study plan; the wording lives in
// components/coach/plan/planText.ts.

// Why a recommendation is made, from the most to the least urgent. The number
// is the rank: the lower, the sooner the learner should do it.
export type PlanTier =
  | "overdue-review"
  | "failed-review"
  | "repeated-mistakes"
  | "low-mastery"
  | "unfinished-concept"
  | "reinforcement";

export type PlanTierRank = 1 | 2 | 3 | 4 | 5 | 6;

// What the learner does: a review session, the exercises of a concept, or the
// lesson video (continuing one that was started, or starting the next).
export type PlanActionKind = "review" | "practice" | "lesson";

export type PlanImpact = "high" | "medium" | "low";

// Lengths of the sessions the plan offers.
export type SessionMinutes = 15 | 30 | 45 | 60;

// A fact that explains a recommendation: a number the learner can check.
export type PlanFactCode =
  | "review-overdue" // a: review score, text: priority
  | "forgotten" // the memory of the concept faded
  | "low-review-score" // a: review score
  | "failed-reviews" // a: failed, b: finished reviews
  | "wrong-exercises" // a: still wrong, b: answered
  | "persistent-wrong" // a: wrong after more than one attempt
  | "accuracy" // a: accuracy, b: attempts
  | "unanswered-exercises" // a: never answered
  | "low-mastery" // a: mastery
  | "lesson-progress" // a: watched percent
  | "lesson-remaining" // a: minutes left
  | "next-lesson" // the next lesson of the path
  | "weak-area"; // text: area title, a: area score

export interface PlanFact {
  code: PlanFactCode;
  a?: number;
  b?: number;
  text?: string;
}

export interface PlanAction {
  // "kind:conceptId": an action is never recommended twice.
  id: string;
  kind: PlanActionKind;
  tier: PlanTier;
  rank: PlanTierRank;
  conceptId: string;
  title: string;
  areaTitle: string;
  // Estimated time, in minutes, rounded up to steps of five.
  minutes: number;
  impact: PlanImpact;
  // The mastery points (0-100 scale of one concept) the action can still add.
  gain: number;
  reasons: PlanFact[];
  // What to focus on, from Mistake Intelligence (topics the learner misses).
  focusTopics: string[];
  // Exercises or questions the action is about; 0 for a lesson.
  count: number;
  opens: "review" | "concept";
  // The lesson does not fit the session: only part of it is planned.
  partial: boolean;
}

export interface StudySession {
  // The length the learner chose.
  minutes: SessionMinutes;
  usedMinutes: number;
  actions: PlanAction[];
  // Sum of the actions' mastery points, and what it is on the average mastery
  // of the whole course.
  gain: number;
  averageMasteryGain: number;
}

export interface WeekGoal {
  id: "reviews" | "mistakes" | "practice" | "lessons";
  count: number;
  minutes: number;
  gain: number;
  impact: PlanImpact;
  // Titles of the concepts the goal is about, best first.
  concepts: string[];
}

export interface PlanToday {
  minutes: SessionMinutes;
  session: StudySession;
  // Actions of the highest tiers waiting, in all the plan.
  overdueReviews: number;
  failedReviews: number;
  repeatedMistakes: number;
}

export interface PlanWeek {
  // How many sessions of the recommended length fit the week, from the recent pace.
  sessionsPerWeek: number;
  capacityMinutes: number;
  // Besides today's session.
  goals: WeekGoal[];
}

export interface PlanMilestone {
  completedConcepts: number;
  totalConcepts: number;
  targetPercent: number;
  targetConcepts: number;
  remainingConcepts: number;
  // Lessons completed per week, from the timeline; null without a pace.
  paceConceptsPerWeek: number | null;
  etaDays: number | null;
  averageMastery: number;
  projectedMastery: number;
  masteredConcepts: number;
  projectedMastered: number;
  focus: {
    kind: PlanActionKind | null;
    areaTitle: string | null;
    concepts: string[];
  };
}

export interface StudyPlan {
  // Anything at all to recommend.
  hasWork: boolean;
  recommendedMinutes: SessionMinutes;
  // One per length: 15, 30, 45 and 60 minutes.
  sessions: StudySession[];
  today: PlanToday;
  week: PlanWeek;
  milestone: PlanMilestone;
  // Everything recommended, in order (today's session is the start of it).
  ranked: PlanAction[];
  // The recent activity the plan was built from (from the timeline).
  activity: PlanInput["activity"];
}

// What the engine reads about each concept, already reduced to plain numbers.
export interface PlanConcept {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  // Position in the learning path, which breaks every tie.
  order: number;
  status: ConceptStatus;
  videoCompleted: boolean;
  watchedPercent: number;
  // Length of the lesson, in minutes; 0 when unknown.
  lessonMinutes: number;
  mastery: number;
  masteryStatus: MasteryStatus;
  // The percentage that counts as mastered.
  masteryTarget: number;
  // Mastery points each part can still add (the mastery model's own gap).
  gain: { video: number; practice: number; review: number };
  review: {
    reviewable: boolean;
    needsReview: boolean;
    priority: ReviewPriority;
    score: number;
    reasons: ReviewReason[];
    count: number;
    failed: number;
    lastFailed: boolean;
    // When it was last reviewed (ms since the epoch).
    lastReviewedAt: number | null;
    questionTypes: ExerciseType[];
  };
  practice: {
    total: number;
    answered: number;
    wrong: number;
    attempts: number;
    // Exercises wrong after more than one attempt.
    persistent: number;
    accuracy: number | null;
    // The exercises still to do: the wrong ones and the never answered.
    todoTypes: ExerciseType[];
  };
  // From Mistake Intelligence: topics the learner misses, and its signals.
  difficulties: string[];
  mistakeSignals: string[];
}

export interface PlanInput {
  nowMs: number;
  // In learning-path order.
  concepts: PlanConcept[];
  weakAreas: { areaId: string; title: string; score: number | null }[];
  // The next lesson of the path, when no lesson is in progress.
  nextConceptId: string | null;
  activity: {
    // Days of the last 7 with any study activity.
    activeDays7: number;
    // Lessons completed in the last 7 and 30 days.
    conceptsLast7: number;
    conceptsLast30: number;
    // Days since the last activity; null when there never was any.
    daysSinceActivity: number | null;
  };
}
