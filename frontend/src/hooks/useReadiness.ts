import { useCallback } from "react";
import { getConceptReadiness } from "../services/readinessService";
import type { ConceptReadiness } from "../types/Readiness";
import { useReviewValue } from "./useReview";

// The readiness of a concept, recomputed whenever progress or review change.
export function useConceptReadiness(conceptId: string): ConceptReadiness | null {
  const read = useCallback(() => getConceptReadiness(conceptId), [conceptId]);

  return useReviewValue(read);
}
