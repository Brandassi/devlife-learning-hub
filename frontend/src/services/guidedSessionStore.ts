import type { GuidedSession, SessionSummary } from "../types/GuidedSession";
import type { PlanAction, SessionMinutes, StudyPlan } from "../types/StudyPlan";
import {
  addStep,
  createSession,
  finishSession,
  finishStep,
  goToStep,
  reconcile,
  summarize,
  tick,
} from "./guidedSessionEngine";
import { baselineOf, masteryOf, measureStep } from "./guidedSessionService";
import {
  getGuidedSession,
  publishGuidedSession,
  replaceGuidedSession,
  session,
  setGuidedSession,
  subscribeToGuidedSession,
} from "./guidedSessionState";

export { getGuidedSession, subscribeToGuidedSession };

// Time is added to the step in chunks, so the screen does not redraw every second.
const COMMIT_EVERY_MS = 15_000;
let pendingMs = 0;

function set(next: GuidedSession | null): void {
  if (next !== session) {
    setGuidedSession(next);
  }
}

// Folds the time counted so far into the step being done.
function commitTime(): void {
  if (pendingMs > 0 && session !== null) {
    replaceGuidedSession(tick(session, pendingMs));
  }

  pendingMs = 0;
}

// Starts a session from the plan's session of the chosen length: its actions,
// as the Coach selected them. False when that session has none.
export function startGuidedSession(plan: StudyPlan, minutes: SessionMinutes): boolean {
  const actions = plan.sessions.find((item) => item.minutes === minutes)?.actions ?? [];

  if (actions.length === 0) {
    return false;
  }

  pendingMs = 0;
  set(
    createSession({
      actions,
      minutes,
      nowMs: Date.now(),
      masteryBefore: masteryOf(actions.map((action) => action.conceptId)),
      baseliner: baselineOf,
    }),
  );

  return true;
}

function closeCurrent(status: "completed" | "skipped"): void {
  commitTime();

  if (session === null || session.finishedAt !== null || session.currentIndex < 0) {
    return;
  }

  const step = session.steps[session.currentIndex];

  set(finishStep(session, session.currentIndex, status, measureStep(step), Date.now(), baselineOf));
}

export function completeCurrentStep(): void {
  closeCurrent("completed");
}

export function skipCurrentStep(): void {
  closeCurrent("skipped");
}

export function goToSessionStep(index: number): void {
  commitTime();

  if (session !== null) {
    set(goToStep(session, index, Date.now(), baselineOf));
  }
}

// Includes an action the Coach recommends now, as the step after the current one.
export function includeInSession(action: PlanAction): void {
  commitTime();

  if (session !== null) {
    set(addStep(session, action, Date.now(), baselineOf));
  }
}

// Brings the steps still to do in line with the live plan.
export function reconcileGuidedSession(plan: StudyPlan): void {
  if (session !== null) {
    commitTime();
    set(reconcile(session, plan, Date.now()));
  }
}

// Counts time on the step being done; the page calls it while it is visible.
export function tickGuidedSession(deltaMs: number): void {
  pendingMs += deltaMs;

  if (pendingMs >= COMMIT_EVERY_MS) {
    const before = session;

    commitTime();

    if (session !== before) {
      publishGuidedSession();
    }
  }
}

// Folds in and saves the time counted so far (the page calls it when it closes).
export function flushGuidedSessionTime(): void {
  const before = session;

  commitTime();

  if (session !== before) {
    publishGuidedSession();
  }
}

export function finishGuidedSession(): void {
  commitTime();

  if (session !== null) {
    set(finishSession(session, measureStep, Date.now()));
  }
}

export function discardGuidedSession(): void {
  pendingMs = 0;
  set(null);
}

export function getSessionSummary(): SessionSummary | null {
  return session === null
    ? null
    : summarize(session, masteryOf(session.steps.map((step) => step.action.conceptId)));
}

if (typeof window !== "undefined") {
  // Time counted but not folded in yet is kept when the page is hidden or left.
  const flush = () => {
    const before = session;

    commitTime();

    if (session !== before) {
      publishGuidedSession();
    }
  };

  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flush();
    }
  });
}
