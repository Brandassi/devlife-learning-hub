import { paths } from "../routes";
import type {
  LessonBrief,
  ResumeContext,
  ResumeDecision,
  SessionBrief,
  WaitingBrief,
} from "../types/Resume";
import type { StudyPlan } from "../types/StudyPlan";

// The smart resume decision, as one pure function: where the learner should go
// now. It decides nothing about what is worth studying: that is the study plan's
// work (and the guided session's, and the coach's). It only reads their answers
// in a fixed priority:
//
//   1. a guided session in progress        -> resume the session
//   2. a lesson started, not finished      -> continue the lesson
//   3. the plan's next lesson              -> start it
//   4. none                                -> waiting: what to review or practice
//
// Every place that sends the learner somewhere to continue (the Home card, the
// sidebar, the concepts entry, the coach) calls this, so they cannot disagree.
// services/resumeService.ts gathers the input.

// How many actions the waiting state lists.
const LISTED = 3;

export interface ResumeInput {
  session: SessionBrief | null;
  lesson: LessonBrief | null;
  // The study plan, only asked for when no session or lesson settles the
  // decision: it is the costliest input. Null: the plan is not available, so
  // only the first two states can be decided.
  plan: (() => StudyPlan) | null;
  firstConceptId: string | null;
  totalConcepts: number;
  fallbackNextLesson?: LessonBrief | null;
}

function conceptHref(conceptId: string): string {
  return paths.concept(conceptId);
}

function context(plan: StudyPlan, totalConcepts: number): ResumeContext {
  return {
    completedConcepts: plan.milestone.completedConcepts,
    totalConcepts: plan.milestone.totalConcepts || totalConcepts,
    milestone: plan.milestone,
    daysSinceActivity: plan.activity.daysSinceActivity,
  };
}

const NOTHING = { session: null, lesson: null, nextLesson: null, waiting: null } as const;

// The first concept of the path, or the learner's overview when there is none.
function introductionHref(firstConceptId: string | null): string {
  return firstConceptId === null ? paths.home : conceptHref(firstConceptId);
}

// With a plan the decision is always made; without one, only when a session or
// a lesson settles it.
export function decideResume(input: ResumeInput & { plan: () => StudyPlan }): ResumeDecision;
export function decideResume(input: ResumeInput): ResumeDecision | null;
export function decideResume(input: ResumeInput): ResumeDecision | null {
  const { session, lesson, firstConceptId } = input;

  if (session !== null) {
    return {
      ...NOTHING,
      state: "session",
      href: paths.session,
      redirectHref: paths.session,
      conceptId: session.current?.conceptId ?? null,
      session,
      context: null,
    };
  }

  const plan = input.plan?.() ?? null;
  const known = plan === null ? null : context(plan, input.totalConcepts);

  if (lesson !== null) {
    return {
      ...NOTHING,
      state: "lesson",
      href: conceptHref(lesson.conceptId),
      redirectHref: conceptHref(lesson.conceptId),
      conceptId: lesson.conceptId,
      lesson,
      context: known,
    };
  }

  if (plan === null) {
    return null;
  }

  // A lesson the plan recommends starting (one already started is state 2).
  const next =
    plan.ranked.find(
      (action) =>
        action.kind === "lesson" && action.reasons.some((fact) => fact.code === "next-lesson"),
    ) ?? plan.ranked.find((action) => action.kind === "lesson");

  if (next !== undefined) {
    return {
      ...NOTHING,
      state: "next-lesson",
      href: conceptHref(next.conceptId),
      redirectHref: conceptHref(next.conceptId),
      conceptId: next.conceptId,
      nextLesson: {
        conceptId: next.conceptId,
        title: next.title,
        areaTitle: next.areaTitle,
        minutes: next.minutes,
        reasons: next.reasons,
      },
      context: known,
    };
  }

  if (input.fallbackNextLesson) {
    return {
      ...NOTHING,
      state: "next-lesson",
      href: conceptHref(input.fallbackNextLesson.conceptId),
      redirectHref: conceptHref(input.fallbackNextLesson.conceptId),
      conceptId: input.fallbackNextLesson.conceptId,
      nextLesson: {
        conceptId: input.fallbackNextLesson.conceptId,
        title: input.fallbackNextLesson.title,
        areaTitle: input.fallbackNextLesson.areaTitle,
        minutes: input.fallbackNextLesson.lessonMinutes,
        reasons: [],
      },
      context: known,
    };
  }

  const actions = plan.ranked.filter((action) => action.kind !== "lesson");
  const sessionLength = plan.sessions.find(
    (item) => item.minutes === plan.recommendedMinutes,
  );
  const waiting: WaitingBrief = {
    caughtUp: actions.length === 0,
    actions: actions.slice(0, LISTED),
    reviews: actions.filter((action) => action.kind === "review").slice(0, LISTED),
    practice: actions.filter((action) => action.kind === "practice").slice(0, LISTED),
    sessionMinutes: (sessionLength?.actions.length ?? 0) > 0 ? plan.recommendedMinutes : null,
  };

  return {
    ...NOTHING,
    state: "waiting",
    href: null,
    // With nothing to continue, "concepts" opens where the course begins.
    redirectHref: introductionHref(firstConceptId),
    conceptId: null,
    waiting,
    context: known,
  };
}
