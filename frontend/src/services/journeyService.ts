import type { CoachFact, LearningCoach } from "../types/Coach";
import type { Journey, JourneyFocus, JourneyNext } from "../types/Journey";
import { explainAction } from "./coachExplanation";
import { prerequisiteEdges } from "./generatedData";
import { getLearningCoach } from "./learningCoachService";
import { getConceptMastery } from "./masteryService";
import { getKnowledgeSnapshot } from "./knowledgeService";
import { calculatePercentage, getVideoProgress } from "./progressService";
import { getReadinessBoard } from "./readinessService";
import { countStates, groupByArea } from "./journeyEngine";
import { isLearned } from "../utils/status";

// The journey page's data. It owns nothing: the concepts and their status come
// from the knowledge service (progress plus review), "mastered" from the mastery
// service, and the current focus and next step from the learning coach.

// Of the coach's explanation of a concept that comes next, the facts that are
// about the concept itself. The rest describe the learner's state, not the concept.
const NEXT_FACTS = new Set<CoachFact["code"]>([
  "path-next",
  "no-prerequisites",
  "prerequisites-done",
  "prerequisites-pending",
]);

function buildNext(coach: LearningCoach, now: Date): JourneyNext | null {
  const step = coach.route.next[0];

  if (!step) {
    return null;
  }

  const total = prerequisiteEdges.filter(
    (edge) => edge.target === step.conceptId && edge.source !== step.conceptId,
  ).length;
  const facts = explainAction(
    {
      kind: "next-concept",
      rank: 3,
      conceptId: step.conceptId,
      title: step.title,
      areaTitle: step.areaTitle,
      opens: "concept",
      priority: null,
      reasons: [],
      score: null,
      watchedPercent: null,
      queueSize: 0,
    },
    {
      now,
      review: null,
      exercises: null,
      prerequisites: { total, unmet: step.unmetPrerequisites },
    },
  ).filter(({ code }) => NEXT_FACTS.has(code));

  return { step, facts };
}

// The journey for the current state of the learner. A page that already has
// the coach passes it, so nothing is calculated twice.
export function getJourney(
  coach: LearningCoach = getLearningCoach(),
  now: Date = new Date(),
): Journey {
  const { courseId, concepts, knowledgeAreas } = getKnowledgeSnapshot();
  if (coach.courseId !== courseId) {
    throw new Error(`Coach belongs to course "${coach.courseId}", not "${courseId}".`);
  }
  const conceptById = new Map(concepts.map((concept) => [concept.id, concept]));
  // Only a learned concept can be mastered, so the others are not measured.
  const masteredIds = new Set(
    concepts
      .filter(
        (concept) =>
          isLearned(concept.status) &&
          getConceptMastery(concept.id).status === "MASTERED",
      )
      .map((concept) => concept.id),
  );
  const current = coach.route.current;
  const areas = groupByArea({
    concepts,
    areas: knowledgeAreas,
    masteredIds,
    focusId: current?.conceptId ?? null,
  });
  const counts = countStates(
    areas.flatMap((area) => area.concepts.map((concept) => concept.state)),
  );
  const currentConcept = current ? conceptById.get(current.conceptId) : undefined;
  const focus: JourneyFocus | null =
    current && currentConcept
      ? {
          conceptId: current.conceptId,
          title: current.title,
          areaId: currentConcept.areaId,
          areaTitle: current.areaTitle,
          status: current.status,
          watchedPercent: Math.round(
            getVideoProgress(current.conceptId)?.watchedPercent ?? 0,
          ),
          mastery: getConceptMastery(current.conceptId).percentage,
        }
      : null;

  return {
    courseId,
    total: concepts.length,
    completed: counts.completed,
    percent: calculatePercentage(counts.completed, concepts.length),
    counts,
    focus,
    next: buildNext(coach, now),
    readiness: getReadinessBoard(),
    areas,
  };
}
