import { useMemo } from "react";
import type { AnalyticsDashboard } from "../types/Analytics";
import type { StudyPlan } from "../types/StudyPlan";
import { getStudyPlan } from "../services/studyPlanService";

// The study plan, recomputed whenever the dashboard is: it changes with
// progress, practice and review, and so does the plan. The page passes its
// dashboard, so nothing is calculated twice.
export function useStudyPlan(dashboard: AnalyticsDashboard): StudyPlan {
  return useMemo(() => getStudyPlan(new Date(), dashboard), [dashboard]);
}
