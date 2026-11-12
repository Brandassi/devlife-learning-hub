import type {
  AreaDiagnosis,
  ConceptEvidence,
  Evidence,
  LearningDiagnosis,
  MissedConcept,
  Recommendation,
  RiskConcept,
} from "../types/Diagnosis";
import { REVIEW_CONFIG } from "./reviewScoring";

// The learning diagnosis, as pure functions. It only interprets what the other
// services already measured about each concept (exercise attempts, review
// results, mastery, the status of the lesson); services/diagnosisService.ts
// gathers those inputs. Nothing is stored here.
//
// The practice store keeps, for every exercise, the verdict of the latest
// attempt and how many attempts there were: so "accuracy" is the share of the
// answered exercises whose latest attempt is right, and "attempts" is a count.

export const DIAGNOSIS_CONFIG = {
  // An area is judged from this many answered exercises, or this many reviews.
  minAreaAnswered: 5,
  minAreaReviews: 2,
  // The practice score line: from it an area is strong, under the review
  // engine's accuracy floor it is weak. Between them it is simply fine.
  strongScore: 75,
  weakScore: REVIEW_CONFIG.accuracyFloor,
  // How much the finished reviews weigh next to the practice in the area
  // score, at most (see buildArea: it grows with the number of reviews).
  reviewWeight: 0.4,
  // High attempts and low accuracy: a concept tried at least this many times,
  // with at least this many attempts per answered exercise, under this accuracy.
  riskMinAttempts: 4,
  riskMinAttemptsPerExercise: 1.5,
  riskMaxAccuracy: 60,
  // Beyond this the risk is high: very many attempts, or almost all wrong.
  riskHighAttempts: 6,
  riskHighAccuracy: 34,
  // A review is worth recommending from this priority on.
  reviewMinPriority: ["urgent", "high"],
  // How many items each list shows.
  listSize: 4,
  recommendationSize: 6,
  // Of the recommendations, at most this many are "practice what you learned".
  unpracticedSize: 2,
} as const;

const PRIORITY_VALUE = { urgent: 3, high: 2, medium: 1, low: 0 } as const;

function percent(part: number, total: number): number | null {
  return total === 0 ? null : Math.round((part / total) * 100);
}

// Areas ---------------------------------------------------------------------------

function buildArea(
  area: { id: string; title: string },
  concepts: ConceptEvidence[],
): AreaDiagnosis {
  const members = concepts.filter((concept) => concept.areaId === area.id);
  const sum = (pick: (concept: ConceptEvidence) => number) =>
    members.reduce((total, concept) => total + pick(concept), 0);
  const answered = sum((c) => c.answered);
  const correct = sum((c) => c.correct);
  const wrong = sum((c) => c.wrong);
  const reviewCount = sum((c) => c.reviewCount);
  const reviewPassed = sum((c) => c.reviewPassed);
  const failedReviews = sum((c) => c.reviewFailed);
  const learned = members.filter((concept) => concept.videoCompleted);
  const practiceAccuracy = percent(correct, answered);
  const reviewAccuracy = percent(reviewPassed, reviewCount);
  // One failed review says little: the reviews weigh fully only from the
  // number of reviews an area needs to be judged by them.
  const reviewWeight =
    DIAGNOSIS_CONFIG.reviewWeight *
    Math.min(1, reviewCount / DIAGNOSIS_CONFIG.minAreaReviews);
  const score =
    practiceAccuracy === null
      ? reviewAccuracy
      : reviewAccuracy === null
        ? practiceAccuracy
        : Math.round(
            practiceAccuracy * (1 - reviewWeight) + reviewAccuracy * reviewWeight,
          );
  const failures = wrong + failedReviews;

  return {
    areaId: area.id,
    title: area.title,
    totalConcepts: members.length,
    learnedConcepts: learned.length,
    answered,
    wrong,
    attempts: sum((c) => c.attempts),
    practiceAccuracy,
    reviewAccuracy,
    reviewCount,
    failedReviews,
    score,
    enoughEvidence:
      answered >= DIAGNOSIS_CONFIG.minAreaAnswered ||
      reviewCount >= DIAGNOSIS_CONFIG.minAreaReviews,
    needingReview: learned.filter((concept) => concept.needsReview).length,
    urgentReviews: learned.filter(
      (concept) => concept.needsReview && concept.reviewPriority === "urgent",
    ).length,
    averageReviewScore:
      learned.length === 0
        ? null
        : Math.round(
            learned.reduce((total, concept) => total + concept.reviewScore, 0) /
              learned.length,
          ),
    failures,
    failureRate: percent(failures, answered + reviewCount),
  };
}

// Concepts -------------------------------------------------------------------------

function isRisk(concept: ConceptEvidence): boolean {
  const config = DIAGNOSIS_CONFIG;

  return (
    concept.answered >= 2 &&
    concept.attempts >= config.riskMinAttempts &&
    concept.attempts / concept.answered >= config.riskMinAttemptsPerExercise &&
    concept.accuracy !== null &&
    concept.accuracy < config.riskMaxAccuracy
  );
}

function toRisk(concept: ConceptEvidence): RiskConcept {
  const accuracy = concept.accuracy ?? 0;
  const high =
    concept.attempts >= DIAGNOSIS_CONFIG.riskHighAttempts ||
    accuracy <= DIAGNOSIS_CONFIG.riskHighAccuracy;

  return {
    conceptId: concept.conceptId,
    title: concept.title,
    areaTitle: concept.areaTitle,
    attempts: concept.attempts,
    answered: concept.answered,
    accuracy,
    persistent: concept.persistent,
    level: high ? "high" : "medium",
  };
}

function toMissed(concept: ConceptEvidence): MissedConcept {
  return {
    conceptId: concept.conceptId,
    title: concept.title,
    areaTitle: concept.areaTitle,
    wrong: concept.wrong,
    answered: concept.answered,
    totalExercises: concept.totalExercises,
    attempts: concept.attempts,
    accuracy: concept.accuracy,
    failedReviews: concept.reviewFailed,
  };
}

// Recommendations ------------------------------------------------------------------------
//
// One recommendation per concept, from the first rule that applies. The rules
// go from the strongest evidence to the weakest, and the order inside a rule
// follows how bad the evidence is:
//   1. high attempts, low accuracy   study the concept again before trying more
//   2. a review that failed, or an urgent/high one the learner had practiced
//                                    do the review
//   3. exercises answered wrong      redo them
//   4. a lesson completed without any exercise answered
//                                    practice (kept few: it is the weakest sign)

interface Candidate {
  weight: number;
  recommendation: Recommendation;
}

function candidateFor(
  concept: ConceptEvidence,
  weakAreaIds: ReadonlySet<string>,
  areaScore: ReadonlyMap<string, number | null>,
): Candidate | null {
  const base = {
    conceptId: concept.conceptId,
    title: concept.title,
    areaTitle: concept.areaTitle,
  };
  const weakArea: Evidence[] = weakAreaIds.has(concept.areaId)
    ? [
        {
          code: "weak-area",
          a: areaScore.get(concept.areaId) ?? 0,
          text: concept.areaTitle,
        },
      ]
    : [];
  const areaBonus = weakArea.length > 0 ? 8 : 0;

  if (isRisk(concept)) {
    const risk = toRisk(concept);

    return {
      weight: 100 + (risk.level === "high" ? 20 : 0) + areaBonus,
      recommendation: {
        id: `concept:${concept.conceptId}`,
        kind: "concept",
        ...base,
        count: 0,
        evidence: [
          { code: "high-attempts-low-accuracy", a: concept.attempts, b: risk.accuracy },
          ...(concept.persistent > 0
            ? [{ code: "persistent-wrong" as const, a: concept.persistent }]
            : []),
          ...weakArea,
        ],
      },
    };
  }

  const practiced = concept.answered > 0 || concept.reviewCount > 0;
  const urgent =
    concept.needsReview &&
    concept.reviewPriority !== null &&
    (DIAGNOSIS_CONFIG.reviewMinPriority as readonly string[]).includes(
      concept.reviewPriority,
    );

  if (concept.lastReviewFailed || (urgent && practiced)) {
    return {
      weight:
        80 +
        (concept.lastReviewFailed ? 12 : 0) +
        PRIORITY_VALUE[concept.reviewPriority ?? "low"] * 3 +
        areaBonus,
      recommendation: {
        id: `review:${concept.conceptId}`,
        kind: "review",
        ...base,
        count: 0,
        evidence: [
          ...(concept.lastReviewFailed
            ? [{ code: "failed-review" as const, a: concept.reviewFailed, b: concept.reviewCount }]
            : []),
          ...(concept.needsReview
            ? [{ code: "review-due" as const, text: concept.reviewPriority ?? "low" }]
            : []),
          ...(concept.reviewScore < REVIEW_CONFIG.threshold
            ? [{ code: "low-review-score" as const, a: concept.reviewScore }]
            : []),
          ...weakArea,
        ],
      },
    };
  }

  if (concept.wrong > 0) {
    return {
      weight: 60 + concept.wrong * 5 + concept.persistent * 4 + areaBonus,
      recommendation: {
        id: `exercises:${concept.conceptId}`,
        kind: "exercises",
        ...base,
        count: concept.wrong,
        evidence: [
          { code: "wrong-exercises", a: concept.wrong, b: concept.answered },
          ...(concept.persistent > 0
            ? [{ code: "persistent-wrong" as const, a: concept.persistent }]
            : []),
          ...weakArea,
        ],
      },
    };
  }

  if (concept.videoCompleted && concept.answered === 0 && concept.totalExercises > 0) {
    return {
      weight: 20 + areaBonus,
      recommendation: {
        id: `practice:${concept.conceptId}`,
        kind: "exercises",
        ...base,
        count: concept.totalExercises,
        evidence: [
          { code: "lesson-completed" },
          { code: "no-practice", a: concept.totalExercises },
          ...weakArea,
        ],
      },
    };
  }

  return null;
}

function buildRecommendations(
  concepts: ConceptEvidence[],
  areas: AreaDiagnosis[],
): Recommendation[] {
  const weakAreaIds = new Set(
    areas.filter(isWeak).map((area) => area.areaId),
  );
  const areaScore = new Map(areas.map((area) => [area.areaId, area.score]));
  // Later concepts of the path come first among equals: they are the freshest.
  const candidates = concepts
    .map((concept, order) => ({
      order,
      candidate: candidateFor(concept, weakAreaIds, areaScore),
    }))
    .flatMap(({ order, candidate }) => (candidate ? [{ order, ...candidate }] : []))
    .sort((a, b) => b.weight - a.weight || b.order - a.order);
  const picked: Recommendation[] = [];
  let unpracticed = 0;

  for (const { recommendation } of candidates) {
    const isUnpracticed = recommendation.id.startsWith("practice:");

    if (isUnpracticed && unpracticed >= DIAGNOSIS_CONFIG.unpracticedSize) {
      continue;
    }

    unpracticed += isUnpracticed ? 1 : 0;
    picked.push(recommendation);

    if (picked.length === DIAGNOSIS_CONFIG.recommendationSize) {
      break;
    }
  }

  return picked;
}

// Whole diagnosis -------------------------------------------------------------------------

function isStrong(area: AreaDiagnosis): boolean {
  return (
    area.enoughEvidence &&
    area.score !== null &&
    area.score >= DIAGNOSIS_CONFIG.strongScore
  );
}

function isWeak(area: AreaDiagnosis): boolean {
  return (
    area.enoughEvidence &&
    area.score !== null &&
    area.score < DIAGNOSIS_CONFIG.weakScore
  );
}

export function buildLearningDiagnosis(input: {
  // In learning-path order.
  concepts: ConceptEvidence[];
  areas: { id: string; title: string }[];
}): LearningDiagnosis {
  const { concepts } = input;
  const areas = input.areas.map((area) => buildArea(area, concepts));
  const size = DIAGNOSIS_CONFIG.listSize;
  const byScore = (a: AreaDiagnosis, b: AreaDiagnosis) =>
    (b.score ?? 0) - (a.score ?? 0) || b.answered - a.answered;

  return {
    hasEvidence: concepts.some(
      (concept) => concept.answered > 0 || concept.reviewCount > 0,
    ),
    answeredExercises: concepts.reduce((total, c) => total + c.answered, 0),
    finishedReviews: concepts.reduce((total, c) => total + c.reviewCount, 0),
    strongAreas: areas.filter(isStrong).sort(byScore).slice(0, size),
    weakAreas: areas
      .filter(isWeak)
      .sort((a, b) => byScore(b, a))
      .slice(0, size),
    unjudgedAreas: areas.filter(
      (area) =>
        !area.enoughEvidence &&
        (area.answered > 0 || area.reviewCount > 0 || area.learnedConcepts > 0),
    ).length,
    failedAreas: areas
      .filter((area) => area.failures > 0)
      .sort(
        (a, b) =>
          b.failures - a.failures || (b.failureRate ?? 0) - (a.failureRate ?? 0),
      )
      .slice(0, size),
    reviewRiskAreas: areas
      .filter((area) => area.needingReview > 0)
      .sort(
        (a, b) =>
          b.urgentReviews - a.urgentReviews ||
          b.needingReview / Math.max(b.learnedConcepts, 1) -
            a.needingReview / Math.max(a.learnedConcepts, 1) ||
          b.needingReview - a.needingReview,
      )
      .slice(0, size),
    missedConcepts: concepts
      .filter((concept) => concept.wrong > 0 || concept.reviewFailed > 0)
      .map(toMissed)
      .sort(
        (a, b) =>
          b.wrong - a.wrong ||
          b.failedReviews - a.failedReviews ||
          b.attempts - a.attempts ||
          (a.accuracy ?? 100) - (b.accuracy ?? 100),
      )
      .slice(0, size + 1),
    riskConcepts: concepts
      .filter(isRisk)
      .map(toRisk)
      .sort(
        (a, b) =>
          Number(b.level === "high") - Number(a.level === "high") ||
          b.attempts - a.attempts ||
          a.accuracy - b.accuracy,
      )
      .slice(0, size + 1),
    recommendations: buildRecommendations(concepts, areas),
  };
}
