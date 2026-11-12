import { getMistakeIntelligence } from "../services/mistakeService";
import type { MistakeIntelligence } from "../types/Mistakes";
import { useReviewValue } from "./useReview";

// What the learner struggles with, recomputed whenever progress, practice or
// review change.
export function useMistakeIntelligence(): MistakeIntelligence {
  return useReviewValue(getMistakeIntelligence);
}
