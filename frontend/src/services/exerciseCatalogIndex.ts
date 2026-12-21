import exerciseConceptIndexJson from "../generated/exerciseConceptIndex.json";

const exerciseConceptIndex: Readonly<Record<string, string>> = exerciseConceptIndexJson;
const exerciseCounts = new Map<string, number>();

for (const conceptId of Object.values(exerciseConceptIndex)) {
  exerciseCounts.set(conceptId, (exerciseCounts.get(conceptId) ?? 0) + 1);
}

export function getExerciseCountByConceptId(conceptId: string): number {
  return exerciseCounts.get(conceptId) ?? 0;
}
