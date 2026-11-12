import { useMemo } from "react";
import { getResume, getResumeShortcut } from "../services/resumeService";
import type { ResumeDecision } from "../types/Resume";
import type { StudyPlan } from "../types/StudyPlan";
import { useGuidedSession } from "./useGuidedSession";
import { useProgressRevision } from "./useProgressRevision";

// The cheap decision (a session or a lesson in progress, or null), kept up to
// date as the session and the progress change. It never builds the study plan.
export function useResumeShortcut(): ResumeDecision | null {
  const session = useGuidedSession();
  const revision = useProgressRevision();

  // The session and the revision are what invalidate the decision.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getResumeShortcut(), [session, revision]);
}

// The whole decision, from the page's study plan.
export function useResume(plan: StudyPlan): ResumeDecision {
  const session = useGuidedSession();
  const revision = useProgressRevision();

  // The session and the revision are what invalidate the decision.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getResume(plan), [plan, session, revision]);
}
