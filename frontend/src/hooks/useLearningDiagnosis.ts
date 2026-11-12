import { getLearningDiagnosis } from "../services/diagnosisService";
import type { LearningDiagnosis } from "../types/Diagnosis";
import { useReviewValue } from "./useReview";

// The learning diagnosis, recomputed whenever progress, practice or review change.
export function useLearningDiagnosis(): LearningDiagnosis {
  return useReviewValue(getLearningDiagnosis);
}
