import type { PlanAction, SessionMinutes } from "./StudyPlan";

// Language-neutral data of the guided study session; the wording lives in
// components/session/sessionText.ts.
//
// A session executes the actions the Coach already selected: it plans nothing.
// It is the study plan's session, frozen at the start, plus what happened while
// the learner went through it.

// pending: not reached yet. current: being done. completed: its goal was met
// (or the learner closed it with progress). skipped: left without finishing.
// resolved: the Coach no longer recommends it, so there is nothing left to do.
export type StepStatus = "pending" | "current" | "completed" | "skipped" | "resolved";

// What the step started from, captured when it first became current, so what
// it produced can be measured against it.
export interface StepBaseline {
  startedAtIso: string;
  // review: reviews finished when the step began.
  reviewCount: number;
  // lesson: watched percent when it began, and the percent the step aims at.
  watchedPercent: number;
  targetPercent: number;
  // practice: the exercises to do, as the plan counted them.
  exerciseIds: string[];
}

// What the step produced so far, measured against its baseline.
export interface StepMeasure {
  // Its goal was met: a review finished, every exercise tried, or the planned
  // part of the lesson watched.
  done: boolean;
  // 0 to 1.
  fraction: number;
  reviewsCompleted: number;
  exercisesAttempted: number;
  exercisesTotal: number;
  exercisesCorrect: number;
  // Percentage points of the lesson watched during the step.
  lessonGain: number;
}

export interface SessionStep {
  // The id of the plan's action ("kind:conceptId"): one step per action.
  id: string;
  action: PlanAction;
  status: StepStatus;
  // Time the learner spent on the step, with the page visible.
  activeMs: number;
  startedAt: number | null;
  finishedAt: number | null;
  baseline: StepBaseline | null;
  // Measured when the step is closed; null while it is not.
  measure: StepMeasure | null;
}

export interface GuidedSession {
  version: 1;
  id: string;
  // The length of the plan's session it was started from.
  minutes: SessionMinutes;
  startedAt: number;
  finishedAt: number | null;
  // The step being done; -1 when none is left to do.
  currentIndex: number;
  steps: SessionStep[];
  // Mastery of each concept of the steps when the session started.
  masteryBefore: Record<string, number>;
}

export interface SessionProgress {
  total: number;
  completed: number;
  skipped: number;
  resolved: number;
  // Steps still to do, the current one included.
  remaining: number;
  // 1-based position of the current step; null when none is left.
  currentNumber: number | null;
  // Steps closed in any way, over all of them, 0-100.
  percent: number;
  // What is left, in minutes: what the current step still needs plus the
  // estimate of the steps after it.
  remainingMinutes: number;
  investedMs: number;
  next: SessionStep | null;
}

export interface SessionConceptChange {
  conceptId: string;
  title: string;
  before: number;
  after: number;
}

export interface SessionSummary {
  stepsTotal: number;
  stepsExecuted: number;
  stepsSkipped: number;
  stepsResolved: number;
  investedMs: number;
  plannedMinutes: number;
  reviewsCompleted: number;
  lessonsProgressed: number;
  exercisesAttempted: number;
  exercisesCorrect: number;
  concepts: SessionConceptChange[];
  masteryBefore: number | null;
  masteryAfter: number | null;
}
