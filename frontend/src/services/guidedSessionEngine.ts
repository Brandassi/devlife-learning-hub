import type {
  GuidedSession,
  SessionConceptChange,
  SessionProgress,
  SessionStep,
  SessionSummary,
  StepBaseline,
  StepMeasure,
  StepStatus,
} from "../types/GuidedSession";
import type { PlanAction, SessionMinutes, StudyPlan } from "../types/StudyPlan";

// The guided study session, as pure functions: state in, state out. It plans
// nothing. The steps are the actions the Coach already selected (the plan's
// session of the chosen length), frozen when the session starts; what changes
// afterwards is only how far the learner got, and what the live plan says about
// the steps still to do (see reconcile). services/guidedSessionService.ts reads
// the other services to capture baselines and measure steps;
// services/guidedSessionStore.ts keeps the session while the app runs.
//
// States of a step, and what moves it:
//   pending  --activate-->  current            it became the one being done
//   current  --finish-->    completed | skipped
//   current  --goTo-->      pending            the learner went elsewhere (work is kept)
//   skipped  --goTo-->      current            reopened
//   pending  --reconcile--> resolved           the Coach no longer recommends it
//   pending  --activate-->  resolved           nothing left to do when it was reached
// A session is active until finishSession; then it is read-only history.

export type Baseliner = (action: PlanAction) => StepBaseline | null;

// What a step can still be asked to measure; the service decides how.
export type Measurer = (step: SessionStep) => StepMeasure | null;

const CLOSED: readonly StepStatus[] = ["completed", "skipped", "resolved"];
const OPEN: readonly StepStatus[] = ["pending", "current"];

export function isClosed(step: SessionStep): boolean {
  return CLOSED.includes(step.status);
}

export function isOpen(step: SessionStep): boolean {
  return OPEN.includes(step.status);
}

function replaceAt(steps: SessionStep[], index: number, step: SessionStep): SessionStep[] {
  return steps.map((item, at) => (at === index ? step : item));
}

// The next step still to do after `index`; the first one of all when there is
// none after it. -1 when nothing is pending.
export function nextPendingIndex(steps: readonly SessionStep[], after: number): number {
  const later = steps.findIndex((step, at) => at > after && step.status === "pending");

  return later !== -1 ? later : steps.findIndex((step) => step.status === "pending");
}

// Makes a step the current one. A step with nothing left to do is resolved
// instead, and the next one is tried.
function activate(
  session: GuidedSession,
  index: number,
  nowMs: number,
  baseliner: Baseliner,
): GuidedSession {
  let steps = session.steps;
  let at = index;

  while (at !== -1) {
    const step = steps[at];
    const baseline = step.baseline ?? baseliner(step.action);

    if (baseline === null) {
      steps = replaceAt(steps, at, { ...step, status: "resolved", finishedAt: nowMs });
      at = nextPendingIndex(steps, at);
      continue;
    }

    steps = replaceAt(steps, at, {
      ...step,
      status: "current",
      baseline,
      startedAt: step.startedAt ?? nowMs,
    });

    return { ...session, steps, currentIndex: at };
  }

  return { ...session, steps, currentIndex: -1 };
}

export function createSession(input: {
  actions: readonly PlanAction[];
  minutes: SessionMinutes;
  nowMs: number;
  masteryBefore: Record<string, number>;
  baseliner: Baseliner;
}): GuidedSession {
  const { actions, minutes, nowMs, masteryBefore, baseliner } = input;
  const steps = actions.map(
    (action): SessionStep => ({
      id: action.id,
      action,
      status: "pending",
      activeMs: 0,
      startedAt: null,
      finishedAt: null,
      baseline: null,
      measure: null,
    }),
  );
  const session: GuidedSession = {
    version: 1,
    id: String(nowMs),
    minutes,
    startedAt: nowMs,
    finishedAt: null,
    currentIndex: -1,
    steps,
    masteryBefore,
  };

  return activate(session, steps.length > 0 ? 0 : -1, nowMs, baseliner);
}

// Transitions --------------------------------------------------------------------------

// Closes a step and moves on to the next one to do.
export function finishStep(
  session: GuidedSession,
  index: number,
  status: "completed" | "skipped",
  measure: StepMeasure | null,
  nowMs: number,
  baseliner: Baseliner,
): GuidedSession {
  const step = session.steps[index];

  if (!step || !isOpen(step) || session.finishedAt !== null) {
    return session;
  }

  const steps = replaceAt(session.steps, index, { ...step, status, measure, finishedAt: nowMs });
  const closed = { ...session, steps };

  return index === session.currentIndex
    ? activate(closed, nextPendingIndex(steps, index), nowMs, baseliner)
    : closed;
}

// Goes to another step. The one being done goes back to pending, keeping its
// time and baseline, so nothing already done is lost.
export function goToStep(
  session: GuidedSession,
  index: number,
  nowMs: number,
  baseliner: Baseliner,
): GuidedSession {
  const target = session.steps[index];

  if (
    !target ||
    session.finishedAt !== null ||
    index === session.currentIndex ||
    !(target.status === "pending" || target.status === "skipped")
  ) {
    return session;
  }

  let steps = session.steps;
  const previous = steps[session.currentIndex];

  if (previous) {
    steps = replaceAt(steps, session.currentIndex, { ...previous, status: "pending" });
  }

  steps = replaceAt(steps, index, { ...target, status: "pending", measure: null, finishedAt: null });

  return activate({ ...session, steps }, index, nowMs, baseliner);
}

// Adds an action the Coach recommends, as the step after the current one.
export function addStep(
  session: GuidedSession,
  action: PlanAction,
  nowMs: number,
  baseliner: Baseliner,
): GuidedSession {
  if (session.finishedAt !== null || session.steps.some((step) => step.id === action.id)) {
    return session;
  }

  const added: SessionStep = {
    id: action.id,
    action,
    status: "pending",
    activeMs: 0,
    startedAt: null,
    finishedAt: null,
    baseline: null,
    measure: null,
  };
  const at = session.currentIndex === -1 ? session.steps.length : session.currentIndex + 1;
  const steps = [...session.steps.slice(0, at), added, ...session.steps.slice(at)];
  const next = { ...session, steps };

  return session.currentIndex === -1 ? activate(next, at, nowMs, baseliner) : next;
}

// Adds time to the step being done.
export function tick(session: GuidedSession, ms: number): GuidedSession {
  const step = session.steps[session.currentIndex];

  if (!step || ms <= 0 || session.finishedAt !== null) {
    return session;
  }

  return {
    ...session,
    steps: replaceAt(session.steps, session.currentIndex, { ...step, activeMs: step.activeMs + ms }),
  };
}

// Ends the session. The step being done is closed with what it produced; the
// steps not reached are skipped.
export function finishSession(
  session: GuidedSession,
  measure: Measurer,
  nowMs: number,
): GuidedSession {
  if (session.finishedAt !== null) {
    return session;
  }

  const steps = session.steps.map((step): SessionStep => {
    if (step.status === "current") {
      const measured = measure(step);

      return {
        ...step,
        status: measured?.done ? "completed" : "skipped",
        measure: measured,
        finishedAt: nowMs,
      };
    }

    return step.status === "pending" ? { ...step, status: "skipped", finishedAt: nowMs } : step;
  });

  return { ...session, steps, currentIndex: -1, finishedAt: nowMs };
}

// The live plan ------------------------------------------------------------------------

function sameAction(a: PlanAction, b: PlanAction): boolean {
  return (
    a.minutes === b.minutes &&
    a.gain === b.gain &&
    a.impact === b.impact &&
    a.tier === b.tier &&
    a.count === b.count &&
    JSON.stringify(a.reasons) === JSON.stringify(b.reasons) &&
    JSON.stringify(a.focusTopics) === JSON.stringify(b.focusTopics)
  );
}

// Keeps the steps still to do in line with what the Coach says now. A step the
// plan no longer recommends is resolved (the learner already did it, or it no
// longer matters); one it still recommends takes the plan's current details.
// The step being done is never touched: it usually leaves the plan because of
// the learner's own work. Nothing is added: see suggestionsOf.
export function reconcile(session: GuidedSession, live: StudyPlan, nowMs: number): GuidedSession {
  if (session.finishedAt !== null) {
    return session;
  }

  const byId = new Map(live.ranked.map((action) => [action.id, action]));
  let changed = false;
  const steps = session.steps.map((step): SessionStep => {
    if (step.status !== "pending") {
      return step;
    }

    const liveAction = byId.get(step.id);

    if (liveAction === undefined) {
      changed = true;

      return { ...step, status: "resolved", finishedAt: nowMs };
    }

    // A part of a lesson stays the part that was planned.
    const action: PlanAction = {
      ...liveAction,
      minutes: step.action.partial ? step.action.minutes : liveAction.minutes,
      partial: step.action.partial,
    };

    if (sameAction(action, step.action)) {
      return step;
    }

    changed = true;

    return { ...step, action };
  });

  return changed ? { ...session, steps } : session;
}

// What the Coach recommends now, among its most urgent actions (overdue and
// failed reviews, repeated mistakes), that the session does not have: the
// learner may include them. Never added on its own.
export function suggestionsOf(session: GuidedSession, live: StudyPlan, limit = 2): PlanAction[] {
  const ids = new Set(session.steps.map((step) => step.id));

  return live.ranked.filter((action) => action.rank <= 3 && !ids.has(action.id)).slice(0, limit);
}

// Derived -----------------------------------------------------------------------------------

const MINUTE_MS = 60_000;

// currentMeasure: what the current step has produced, so a finished step does
// not count as time still to spend.
export function progressOf(
  session: GuidedSession,
  currentMeasure: StepMeasure | null = null,
): SessionProgress {
  const { steps, currentIndex } = session;
  const total = steps.length;
  const count = (status: StepStatus) => steps.filter((step) => step.status === status).length;
  const closed = steps.filter(isClosed).length;
  let remainingMinutes = 0;

  steps.forEach((step, index) => {
    if (step.status === "pending") {
      remainingMinutes += step.action.minutes;
    } else if (step.status === "current" && index === currentIndex && !currentMeasure?.done) {
      remainingMinutes += Math.max(0, Math.ceil(step.action.minutes - step.activeMs / MINUTE_MS));
    }
  });

  const nextIndex = currentIndex === -1 ? -1 : nextPendingIndex(steps, currentIndex);

  return {
    total,
    completed: count("completed"),
    skipped: count("skipped"),
    resolved: count("resolved"),
    remaining: steps.filter(isOpen).length,
    currentNumber: currentIndex === -1 ? null : currentIndex + 1,
    percent: total === 0 ? 0 : Math.round((closed / total) * 100),
    remainingMinutes,
    investedMs: steps.reduce((sum, step) => sum + step.activeMs, 0),
    next: nextIndex === -1 || nextIndex === currentIndex ? null : steps[nextIndex],
  };
}

function average(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

// What the session produced. masteryAfter: the mastery of each concept now.
export function summarize(
  session: GuidedSession,
  masteryAfter: Record<string, number>,
): SessionSummary {
  const { steps } = session;
  const measures = steps.flatMap((step) => (step.measure ? [{ step, measure: step.measure }] : []));
  const conceptIds = [...new Set(steps.map((step) => step.action.conceptId))];
  const titles = new Map(steps.map((step) => [step.action.conceptId, step.action.title]));
  const concepts = conceptIds.flatMap((conceptId): SessionConceptChange[] => {
    const before = session.masteryBefore[conceptId];
    const after = masteryAfter[conceptId];

    return before === undefined || after === undefined
      ? []
      : [{ conceptId, title: titles.get(conceptId) ?? conceptId, before, after }];
  });

  return {
    stepsTotal: steps.length,
    stepsExecuted: steps.filter((step) => step.status === "completed").length,
    stepsSkipped: steps.filter((step) => step.status === "skipped").length,
    stepsResolved: steps.filter((step) => step.status === "resolved").length,
    investedMs: steps.reduce((sum, step) => sum + step.activeMs, 0),
    plannedMinutes: steps
      .filter((step) => step.status !== "resolved")
      .reduce((sum, step) => sum + step.action.minutes, 0),
    reviewsCompleted: measures.reduce((sum, { measure }) => sum + measure.reviewsCompleted, 0),
    lessonsProgressed: measures.filter(
      ({ step, measure }) => step.action.kind === "lesson" && measure.lessonGain > 0,
    ).length,
    exercisesAttempted: measures.reduce((sum, { measure }) => sum + measure.exercisesAttempted, 0),
    exercisesCorrect: measures.reduce((sum, { measure }) => sum + measure.exercisesCorrect, 0),
    concepts,
    masteryBefore: average(concepts.map((concept) => concept.before)),
    masteryAfter: average(concepts.map((concept) => concept.after)),
  };
}
