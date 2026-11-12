import type { LearningCoach } from "../types/Coach";
import type { CoachInsights, ReviewSituation } from "../types/CoachInsights";
import {
  buildImpact,
  buildWhy,
  pickNext,
  summarizeRisk,
} from "./coachInsightsEngine";
import type { AdviceInput } from "./coachInsightsEngine";
import { prerequisiteEdges } from "./generatedData";
import { getKnowledgeSnapshot } from "./knowledgeService";
import { getMasteryGap } from "./masteryService";
import { calculatePercentage, getProgressSnapshot } from "./progressService";
import { getConceptReview, getReviewQueue } from "./reviewService";

// The advice behind the coach's recommendation: why it is first, what it changes,
// what it opens and the review risks around it. It owns no data and never picks
// the recommendation: that is the coach's (`coach.action`). The concepts and
// areas come from the knowledge service, the learned set from the progress
// service, the relations from the graph, the reviews from the review service,
// and coachInsightsEngine describes them.

// The advice for the coach's current recommendation. A page that already has
// the coach passes it, so nothing is calculated twice.
export function getCoachInsights(
  coach: LearningCoach,
  now: Date = new Date(),
): CoachInsights {
  const { concepts, knowledgeAreas } = getKnowledgeSnapshot();
  const learnedIds = getProgressSnapshot().completedIds;
  const queue = getReviewQueue();
  const learnedConcepts = concepts.filter(({ id }) => learnedIds.has(id));
  const risk = summarizeRisk({
    queue,
    reviews: learnedConcepts.map(({ id, title }) => {
      const review = getConceptReview(id, now.getTime());

      return {
        conceptId: id,
        title,
        needsReview: review.needsReview,
        nextSuggestedReviewAt: review.nextSuggestedReviewAt,
      };
    }),
    learned: learnedIds.size,
    nowMs: now.getTime(),
  });
  const action = coach.action;

  if (!action) {
    return { conceptId: null, why: null, impact: null, next: [], risk };
  }

  const concept = getConceptReview(action.conceptId, now.getTime());
  const gap = getMasteryGap(action.conceptId);
  const review: ReviewSituation = {
    concept: learnedIds.has(action.conceptId)
      ? {
          score: Math.round(concept.score),
          priority: concept.priority,
          needsReview: concept.needsReview,
        }
      : null,
    queueSize: queue.length,
    urgent: risk.urgent,
  };
  const input: AdviceInput = {
    action,
    concepts: concepts.map(({ id, title, areaId }) => ({ id, title, areaId })),
    areas: knowledgeAreas.map(({ id, title, totalConcepts, learnedConcepts }) => ({
      id,
      title,
      total: totalConcepts,
      learned: learnedConcepts,
    })),
    edges: prerequisiteEdges,
    learnedIds,
    lastCompletedId: coach.route.completed.at(-1)?.conceptId ?? null,
    routeIds: [
      ...(coach.route.current ? [coach.route.current.conceptId] : []),
      ...coach.route.next.map((step) => step.conceptId),
    ],
    review,
    mastery: { percentage: gap.percentage, target: gap.target },
    percentOf: calculatePercentage,
  };

  return {
    conceptId: action.conceptId,
    why: buildWhy(input),
    impact: buildImpact(input),
    next: pickNext(input),
    risk,
  };
}
