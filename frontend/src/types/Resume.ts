import type { PlanAction, PlanFact, PlanMilestone, SessionMinutes } from "./StudyPlan";

// Language-neutral data of the smart resume decision; the wording lives in
// components/resume/resumeText.ts.

// Where the learner should go, by fixed priority:
//   session      a guided session is in progress
//   lesson       a lesson was started and not finished
//   next-lesson  the next lesson the study plan recommends
//   waiting      none of them: nothing to start, only what to review or practice
export type ResumeState = "session" | "lesson" | "next-lesson" | "waiting";

// The guided session in progress, reduced to what the card shows.
export interface SessionBrief {
  minutes: SessionMinutes;
  // 1-based; null when every step is closed and only finishing is left.
  currentNumber: number | null;
  total: number;
  current: PlanAction | null;
  next: PlanAction | null;
  remainingMinutes: number;
}

// A lesson started and not finished.
export interface LessonBrief {
  conceptId: string;
  title: string;
  areaTitle: string;
  watchedPercent: number;
  // Length of the whole lesson, in minutes; 0 when unknown.
  lessonMinutes: number;
}

export interface NextLessonBrief {
  conceptId: string;
  title: string;
  areaTitle: string;
  // The plan's estimate for the lesson.
  minutes: number;
  reasons: PlanFact[];
}

export interface WaitingBrief {
  // Nothing at all to review or practice either.
  caughtUp: boolean;
  // What the plan recommends instead of a lesson, in its order.
  actions: PlanAction[];
  reviews: PlanAction[];
  practice: PlanAction[];
  // The length of the plan's session, when it has one to start.
  sessionMinutes: SessionMinutes | null;
}

export interface ResumeContext {
  completedConcepts: number;
  totalConcepts: number;
  milestone: PlanMilestone;
  // Days since the last study activity; null when there never was any.
  daysSinceActivity: number | null;
}

export interface ResumeDecision {
  state: ResumeState;
  // Where the one primary action leads; null in the waiting state, which has
  // none (it lists what to do).
  href: string | null;
  // Where a plain "go to concepts" leads: the same decision, with the first
  // concept of the path when there is nothing better.
  redirectHref: string;
  // The concept the decision is about, when it has one.
  conceptId: string | null;
  session: SessionBrief | null;
  lesson: LessonBrief | null;
  nextLesson: NextLessonBrief | null;
  waiting: WaitingBrief | null;
  // Known when the study plan was available.
  context: ResumeContext | null;
}
