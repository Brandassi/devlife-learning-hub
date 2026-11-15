import type { AreaPerformance } from "../types/Analytics";
import type { ConceptStatus } from "../types/Concept";
import type {
  AreaInsight,
  ConceptInsight,
  LearningInsights,
  NextConceptRecommendation,
  ReviewTargetRecommendation,
} from "../types/Insights";
import type { ReviewQueueItem } from "../types/Review";

// Learning insights: a read-only interpretation of what the other engines
// already measure (mastery, review, practice, areas). Nothing here is
// stored and nothing reads the stores directly: the analytics service gathers
// the inputs and this module only decides what they mean.

export interface InsightsInput {
  // In learning-path order, which breaks every tie.
  concepts: ConceptInsight[];
  areas: AreaPerformance[];
  currentConcept: {
    conceptId: string;
    status: ConceptStatus;
    watchedPercent: number;
  } | null;
  reviewQueue: ReviewQueueItem[];
}

// Concepts -------------------------------------------------------------------

// The strongest concept has the highest mastery; review score and path order
// break ties. Concepts with no mastery yet cannot be strong.
function pickStrongestConcept(concepts: ConceptInsight[]): ConceptInsight | null {
  const candidates = concepts
    .map((concept, order) => ({ concept, order }))
    .filter(({ concept }) => concept.percentage > 0);

  candidates.sort(
    (a, b) =>
      b.concept.percentage - a.concept.percentage ||
      (b.concept.reviewScore ?? 0) - (a.concept.reviewScore ?? 0) ||
      a.order - b.order,
  );

  return candidates[0]?.concept ?? null;
}

// The weakest concept is the started one with the lowest mastery; fewer
// correct exercises, a lower review score and the path order break ties.
function pickWeakestConcept(concepts: ConceptInsight[]): ConceptInsight | null {
  const candidates = concepts
    .map((concept, order) => ({ concept, order }))
    .filter(({ concept }) => concept.status !== "NOT_STARTED");

  candidates.sort(
    (a, b) =>
      a.concept.percentage - b.concept.percentage ||
      a.concept.practiceCorrect - b.concept.practiceCorrect ||
      (a.concept.reviewScore ?? 0) - (b.concept.reviewScore ?? 0) ||
      a.order - b.order,
  );

  return candidates[0]?.concept ?? null;
}

// Areas ----------------------------------------------------------------------

function toAreaInsight(
  area: AreaPerformance,
  concepts: ConceptInsight[],
): AreaInsight {
  return {
    areaId: area.areaId,
    title: area.title,
    averageMastery: area.averageMastery,
    masteredConcepts: area.masteredConcepts,
    totalConcepts: area.totalConcepts,
    startedConcepts: concepts.filter(
      (concept) =>
        concept.areaId === area.areaId && concept.status !== "NOT_STARTED",
    ).length,
    practiceAccuracy: area.practiceAccuracy,
  };
}

// Areas are compared by the average mastery Analytics shows for them, among
// the areas the learner already works on.
function pickAreas(
  areas: AreaInsight[],
): { strongest: AreaInsight | null; weakest: AreaInsight | null } {
  const active = areas
    .map((area, order) => ({ area, order }))
    .filter(({ area }) => area.startedConcepts > 0);

  const strongestFirst = [...active].sort(
    (a, b) =>
      b.area.averageMastery - a.area.averageMastery ||
      (b.area.practiceAccuracy ?? -1) - (a.area.practiceAccuracy ?? -1) ||
      b.area.masteredConcepts - a.area.masteredConcepts ||
      a.order - b.order,
  );
  const weakestFirst = [...active].sort(
    (a, b) =>
      a.area.averageMastery - b.area.averageMastery ||
      (a.area.practiceAccuracy ?? 101) - (b.area.practiceAccuracy ?? 101) ||
      a.order - b.order,
  );

  const strongest = strongestFirst[0]?.area ?? null;
  const weakest = weakestFirst[0]?.area ?? null;

  // One active area is both ends of the scale: there is nothing to compare.
  return {
    strongest,
    weakest: weakest?.areaId === strongest?.areaId ? null : weakest,
  };
}

// Recommendations --------------------------------------------------------------

function recommendNextConcept(
  input: InsightsInput,
): NextConceptRecommendation | null {
  const { currentConcept } = input;
  const concept = input.concepts.find(
    (item) => item.conceptId === currentConcept?.conceptId,
  );

  if (!currentConcept || !concept) {
    return null;
  }

  return {
    conceptId: concept.conceptId,
    title: concept.title,
    areaTitle: concept.areaTitle,
    kind: currentConcept.status === "IN_PROGRESS" ? "continue" : "start",
    status: currentConcept.status,
    watchedPercent: Math.round(currentConcept.watchedPercent),
  };
}

// What the review engine asks for first; without a due concept, the weakest
// concept that is not mastered yet is worth reinforcing.
function recommendReviewTarget(
  input: InsightsInput,
  weakest: ConceptInsight | null,
): ReviewTargetRecommendation | null {
  const [due] = input.reviewQueue;

  if (due) {
    return {
      conceptId: due.conceptId,
      title: due.title,
      areaTitle: due.areaTitle,
      kind: "due",
      priority: due.priority,
      reasons: due.reasons,
      score: Math.round(due.score),
      queueSize: input.reviewQueue.length,
    };
  }

  if (weakest && weakest.status !== "MASTERED") {
    return {
      conceptId: weakest.conceptId,
      title: weakest.title,
      areaTitle: weakest.areaTitle,
      kind: "reinforce",
      priority: null,
      reasons: [],
      score: weakest.percentage,
      queueSize: 0,
    };
  }

  return null;
}

export function buildLearningInsights(input: InsightsInput): LearningInsights {
  const strongest = pickStrongestConcept(input.concepts);
  // Whatever is started and lowest: what a reinforcement would target.
  const weakest = pickWeakestConcept(input.concepts);
  // Shown next to the strongest one, so it must be a different concept.
  const weakestOther = pickWeakestConcept(
    input.concepts.filter((concept) => concept !== strongest),
  );
  const { strongest: strongestArea, weakest: weakestArea } = pickAreas(
    input.areas.map((area) => toAreaInsight(area, input.concepts)),
  );

  return {
    strongestConcept: strongest,
    weakestConcept: weakestOther,
    strongestArea,
    weakestArea,
    nextConcept: recommendNextConcept(input),
    reviewTarget: recommendReviewTarget(input, weakest),
  };
}
