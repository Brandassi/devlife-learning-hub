import type { ConceptLink, ConceptSequence } from "../types/Concept";

// Not-started and in-progress concepts come first: they are what the learner
// still has to act on. The sort is stable, so the original order is kept inside
// each group.
const statusPriority: Record<ConceptLink["status"], number> = {
  IN_PROGRESS: 0,
  NOT_STARTED: 1,
  COMPLETED: 2,
};

export function getNextRecommendedLesson<T extends { status: ConceptLink["status"] }>(
  lessons: readonly T[],
): T | null {
  return lessons.find((lesson) => lesson.status !== "COMPLETED") ?? null;
}

export function getActiveLesson<T extends { status: ConceptLink["status"] }>(
  lessons: readonly T[],
): T | null {
  return (
    lessons.find((lesson) => lesson.status === "IN_PROGRESS") ??
    lessons.find((lesson) => lesson.status === "NOT_STARTED") ??
    null
  );
}

export function sortByStudyPriority(concepts: ConceptLink[]): ConceptLink[] {
  return [...concepts].sort(
    (a, b) => statusPriority[a.status] - statusPriority[b.status],
  );
}

// The course sequence is the most natural "previous"/"next" when it is also a
// direct relation; otherwise a relation stands in for it.
export function pickPrimaryPrerequisite(
  before: ConceptLink[],
  sequence: ConceptSequence,
): ConceptLink | null {
  return (
    before.find((concept) => concept.id === sequence.previous?.id) ??
    before[0] ??
    null
  );
}

export function pickPrimaryNext(
  after: ConceptLink[],
  sequence: ConceptSequence,
): ConceptLink | null {
  return (
    after.find((concept) => concept.id === sequence.next?.id) ??
    sortByStudyPriority(after)[0] ??
    null
  );
}
