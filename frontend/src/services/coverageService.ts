import type {
  AreaCoverage,
  CoverageConcept,
  CoverageLevel,
  CoverageRecommendation,
  CoverageReport,
  ProjectedCoverage,
} from "../types/Coverage";
import {
  concepts as generatedConcepts,
  graphEdges,
  knowledgeAreas as generatedAreas,
} from "./generatedData";
import { getVideoProgress } from "./progressService";
import { getReviewQuestions } from "./reviewService";
import { QUESTIONS_PER_CONCEPT } from "./reviewSessionService";

// Exercise coverage of the learning loop. A concept can only enter the review
// cycle when it has review questions, so the concepts without any are the
// loop's gaps. This reads the same question source the review sessions use
// (see ReviewQuestionProvider), so generated questions count too.

const DEFAULT_RECOMMENDATIONS = 12;
// Keeps the recommendations spread over the areas instead of one big area.
const RECOMMENDATIONS_PER_AREA = 2;

// Priority weights of a recommendation.
const LEARNED_BONUS = 50;
const CONNECTION_WEIGHT = 3;
const CONNECTION_CAP = 10;
const AREA_GAP_WEIGHT = 20;
const MIN_NOTABLE_CONNECTIONS = 3;

const areaTitleById = new Map(generatedAreas.map((a) => [a.id, a.title]));

function toPercent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 1000) / 10;
}

function getLevel(questionCount: number): CoverageLevel {
  if (questionCount === 0) {
    return "none";
  }

  return questionCount >= QUESTIONS_PER_CONCEPT ? "full" : "partial";
}

function getConnections(): Map<string, number> {
  const connections = new Map<string, number>();

  for (const { source, target } of graphEdges) {
    connections.set(source, (connections.get(source) ?? 0) + 1);
    connections.set(target, (connections.get(target) ?? 0) + 1);
  }

  return connections;
}

function toAreaCoverage(
  areaId: string,
  members: CoverageConcept[],
  extra: number = 0,
): AreaCoverage {
  const withExercises = members.filter((c) => c.questionCount > 0).length;
  const fullyCovered = members.filter(
    (c) => getLevel(c.questionCount) === "full",
  ).length;

  return {
    areaId,
    title: areaTitleById.get(areaId) ?? areaId,
    totalConcepts: members.length,
    withExercises: withExercises + extra,
    fullyCovered: fullyCovered + extra,
    coveragePercent: toPercent(withExercises + extra, members.length),
    fullCoveragePercent: toPercent(fullyCovered + extra, members.length),
  };
}

function describe(
  concept: CoverageConcept,
  connections: number,
  areaCoverage: number,
): string[] {
  const reasons: string[] = [];

  if (concept.learned) {
    reasons.push("Já estudado: entraria no ciclo de revisão imediatamente");
  }

  if (connections >= MIN_NOTABLE_CONNECTIONS) {
    reasons.push(`${connections} conexões no grafo de conhecimento`);
  }

  reasons.push(`${concept.areaTitle} tem ${areaCoverage}% de cobertura`);

  return reasons;
}

export function getCoverageReport(
  recommendationCount: number = DEFAULT_RECOMMENDATIONS,
): CoverageReport {
  const connections = getConnections();

  // Learning path order: the generated concept order.
  const concepts: CoverageConcept[] = generatedConcepts.map((concept) => ({
    id: concept.id,
    title: concept.title,
    areaId: concept.areaId,
    areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
    questionCount: getReviewQuestions(concept.id).length,
    learned: getVideoProgress(concept.id)?.status === "COMPLETED",
  }));

  const membersByArea = new Map<string, CoverageConcept[]>();

  for (const concept of concepts) {
    membersByArea.set(concept.areaId, [
      ...(membersByArea.get(concept.areaId) ?? []),
      concept,
    ]);
  }

  const areas = [...membersByArea]
    .map(([areaId, members]) => toAreaCoverage(areaId, members))
    .sort(
      (a, b) =>
        a.coveragePercent - b.coveragePercent ||
        b.totalConcepts - a.totalConcepts,
    );
  const areaCoverageById = new Map(areas.map((a) => [a.areaId, a]));

  const withoutExercises = concepts.filter(
    (c) => getLevel(c.questionCount) === "none",
  );
  const partiallyCovered = concepts.filter(
    (c) => getLevel(c.questionCount) === "partial",
  );
  const learned = concepts.filter((c) => c.learned);
  const learnedWithExercises = learned.filter((c) => c.questionCount > 0);

  // Best concepts first, but at most a few per area.
  const ranked = withoutExercises
    .map((concept) => {
      const linked = connections.get(concept.id) ?? 0;
      const areaCoverage = areaCoverageById.get(concept.areaId)
        ?.coveragePercent ?? 0;

      return {
        concept,
        linked,
        areaCoverage,
        priority:
          (concept.learned ? LEARNED_BONUS : 0) +
          Math.min(linked, CONNECTION_CAP) * CONNECTION_WEIGHT +
          AREA_GAP_WEIGHT * (1 - areaCoverage / 100),
      };
    })
    .sort((a, b) => b.priority - a.priority);

  const perArea = new Map<string, number>();
  const recommendations: CoverageRecommendation[] = [];

  for (const item of ranked) {
    const used = perArea.get(item.concept.areaId) ?? 0;

    if (
      recommendations.length >= recommendationCount ||
      used >= RECOMMENDATIONS_PER_AREA
    ) {
      continue;
    }

    perArea.set(item.concept.areaId, used + 1);
    recommendations.push({
      rank: recommendations.length + 1,
      conceptId: item.concept.id,
      title: item.concept.title,
      areaId: item.concept.areaId,
      areaTitle: item.concept.areaTitle,
      learned: item.concept.learned,
      connections: item.linked,
      priority: Math.round(item.priority * 10) / 10,
      reasons: describe(item.concept, item.linked, item.areaCoverage),
    });
  }

  const recommendedIds = new Set(recommendations.map((r) => r.conceptId));
  const projectedLearned =
    learnedWithExercises.length +
    learned.filter((c) => recommendedIds.has(c.id)).length;
  const projectedAreas = [...membersByArea]
    .map(([areaId, members]) =>
      toAreaCoverage(
        areaId,
        members,
        members.filter((c) => recommendedIds.has(c.id)).length,
      ),
    )
    .sort((a, b) => a.coveragePercent - b.coveragePercent);
  const projected: ProjectedCoverage = {
    added: recommendations.length,
    questionsEach: QUESTIONS_PER_CONCEPT,
    withExercises: concepts.length - withoutExercises.length + recommendations.length,
    coveragePercent: toPercent(
      concepts.length - withoutExercises.length + recommendations.length,
      concepts.length,
    ),
    learnedWithExercises: projectedLearned,
    learnedCoveragePercent: toPercent(projectedLearned, learned.length),
    areas: projectedAreas.map(({ areaId, title, coveragePercent }) => ({
      areaId,
      title,
      coveragePercent,
    })),
  };

  const withExercises = concepts.length - withoutExercises.length;
  const fullyCovered = concepts.filter(
    (c) => getLevel(c.questionCount) === "full",
  ).length;

  return {
    totalConcepts: concepts.length,
    withExercises,
    fullyCovered,
    coveragePercent: toPercent(withExercises, concepts.length),
    fullCoveragePercent: toPercent(fullyCovered, concepts.length),
    learnedConcepts: learned.length,
    learnedWithExercises: learnedWithExercises.length,
    learnedCoveragePercent: toPercent(learnedWithExercises.length, learned.length),
    withoutExercises,
    partiallyCovered,
    areas,
    recommendations,
    projected,
  };
}
