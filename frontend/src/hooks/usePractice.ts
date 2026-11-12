import { useSyncExternalStore } from "react";
import {
  getConceptPracticeStats,
  getExerciseResult,
  subscribeToPractice,
} from "../services/practiceService";
import type { ExerciseResult, PracticeStats } from "../types/Exercise";

// Live practice stats of one concept.
export function usePracticeStats(conceptId: string): PracticeStats {
  return useSyncExternalStore(
    subscribeToPractice,
    () => getConceptPracticeStats(conceptId),
    () => getConceptPracticeStats(conceptId),
  );
}

// Latest result of one exercise; null until it is answered.
export function useExerciseResult(exerciseId: string): ExerciseResult | null {
  return useSyncExternalStore(
    subscribeToPractice,
    () => getExerciseResult(exerciseId),
    () => null,
  );
}
