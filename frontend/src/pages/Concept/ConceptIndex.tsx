import { useMemo } from "react";
import { Navigate } from "react-router-dom";
import { useResumeShortcut } from "../../hooks/useResume";
import { getResume } from "../../services/resumeService";

// "Conceitos" leads where the learner should continue, by the one resume
// decision: the guided session, else the lesson in progress, else the next
// recommended lesson, else the first concept of the course. The study plan is
// only built when a session or a lesson does not settle it.
export default function ConceptIndex() {
  const shortcut = useResumeShortcut();
  const decision = useMemo(() => shortcut ?? getResume(), [shortcut]);

  return <Navigate to={decision.redirectHref} replace />;
}
