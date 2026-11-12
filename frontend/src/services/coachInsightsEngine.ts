import type { CoachAction } from "../types/Coach";
import type {
  AreaRef,
  Continuity,
  ConceptRef,
  ImpactInsight,
  NextConcept,
  ReviewPressure,
  ReviewRisk,
  ReviewSituation,
  RiskConcept,
  WhyInsight,
} from "../types/CoachInsights";
import type { GraphEdge } from "../types/Graph";
import type { ReviewPriority } from "../types/Review";

// What the coach's advice says, as pure functions. They never choose the
// recommendation: they read the one the coach made and describe it from the
// knowledge graph and the progress the other services already measured.
// services/coachInsightsService.ts gathers those inputs.

export interface InsightConcept {
  id: string;
  title: string;
  areaId: string;
}

export interface InsightArea {
  id: string;
  title: string;
  total: number;
  learned: number;
}

export interface AdviceInput {
  action: Pick<CoachAction, "conceptId" | "opens" | "score" | "priority">;
  // Every concept, in learning-path order.
  concepts: readonly InsightConcept[];
  areas: readonly InsightArea[];
  // Relations of the graph: source is a prerequisite of target.
  edges: readonly GraphEdge[];
  learnedIds: ReadonlySet<string>;
  // The latest concept completed on the path.
  lastCompletedId: string | null;
  // The coach's route after the learner's position: current first, then next.
  routeIds: readonly string[];
  review: ReviewSituation;
  mastery: { percentage: number; target: number } | null;
  // Same rounding as the progress shown everywhere else.
  percentOf: (done: number, total: number) => number;
}

// Graph helpers ----------------------------------------------------------------

function relations(edges: readonly GraphEdge[]) {
  const prerequisites = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();

  for (const { source, target } of edges) {
    if (source === target) {
      continue;
    }

    prerequisites.set(target, (prerequisites.get(target) ?? new Set()).add(source));
    dependents.set(source, (dependents.get(source) ?? new Set()).add(target));
  }

  return { prerequisites, dependents };
}

const ref = ({ id, title }: InsightConcept): ConceptRef => ({ id, title });
const areaRef = ({ id, title }: InsightArea): AreaRef => ({ id, title });

// The dependents of a concept that are not learned yet, with how many of their
// prerequisites other than the concept itself are still pending. A dependent with
// none pending opens as soon as the concept is completed.
function pendingDependents(input: AdviceInput) {
  const { prerequisites, dependents } = relations(input.edges);
  const conceptId = input.action.conceptId;
  const byId = new Map(input.concepts.map((concept) => [concept.id, concept]));

  return input.concepts
    .filter(
      (concept) =>
        dependents.get(conceptId)?.has(concept.id) &&
        !input.learnedIds.has(concept.id),
    )
    .map((concept) => ({
      concept: byId.get(concept.id) ?? concept,
      pending: [...(prerequisites.get(concept.id) ?? [])].filter(
        (id) => id !== conceptId && !input.learnedIds.has(id),
      ).length,
    }));
}

// Why this recommendation ------------------------------------------------------

function buildContinuity(input: AdviceInput): Continuity {
  const { action, concepts, areas, learnedIds, lastCompletedId, routeIds } = input;
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const concept = byId.get(action.conceptId);

  if (learnedIds.has(action.conceptId)) {
    const resume = routeIds.find((id) => id !== action.conceptId);

    return {
      kind: "revisit",
      resume: resume && byId.get(resume) ? ref(byId.get(resume) as InsightConcept) : null,
    };
  }

  const last = lastCompletedId ? byId.get(lastCompletedId) : undefined;

  if (!last || !concept) {
    return { kind: "start" };
  }

  const { prerequisites } = relations(input.edges);

  if (prerequisites.get(concept.id)?.has(last.id)) {
    return { kind: "follows", from: ref(last) };
  }

  const area = areas.find((item) => item.id === concept.areaId);
  const lastArea = areas.find((item) => item.id === last.areaId);

  if (last.areaId === concept.areaId && area) {
    return { kind: "same-area", area: areaRef(area), from: ref(last) };
  }

  return {
    kind: "new-area",
    from: lastArea ? areaRef(lastArea) : { id: last.areaId, title: last.areaId },
    to: area ? areaRef(area) : { id: concept.areaId, title: concept.areaId },
  };
}

export function buildWhy(input: AdviceInput): WhyInsight {
  const { prerequisites } = relations(input.edges);
  const byId = new Map(input.concepts.map((concept) => [concept.id, concept]));
  const ids = [...(prerequisites.get(input.action.conceptId) ?? [])];
  const known = ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as InsightConcept] : []));
  const done = known.filter(({ id }) => input.learnedIds.has(id)).map(ref);
  const pending = known.filter(({ id }) => !input.learnedIds.has(id)).map(ref);
  const learned = input.learnedIds.has(input.action.conceptId);
  const dependents = pendingDependents(input);

  return {
    prerequisites: { total: known.length, completed: done.length, done, pending },
    continuity: buildContinuity(input),
    dependents: {
      total: dependents.length,
      // A learned concept has already opened what depended on it.
      unlockable: learned ? 0 : dependents.filter(({ pending: left }) => left === 0).length,
    },
    review: input.review,
  };
}

// Impact preview ----------------------------------------------------------------

export function buildImpact(input: AdviceInput): ImpactInsight {
  const { action, concepts, areas, learnedIds, review, mastery, percentOf } = input;

  if (!learnedIds.has(action.conceptId)) {
    const concept = concepts.find((item) => item.id === action.conceptId);
    const area = areas.find((item) => item.id === concept?.areaId);
    const areaLearned = area?.learned ?? 0;
    const areaTotal = area?.total ?? 0;
    const dependents = pendingDependents(input);

    return {
      kind: "completion",
      unlocked: dependents.filter(({ pending }) => pending === 0).length,
      area: {
        id: area?.id ?? concept?.areaId ?? "",
        title: area?.title ?? concept?.areaId ?? "",
        learned: { before: areaLearned, after: areaLearned + 1 },
        total: areaTotal,
        percent: {
          before: percentOf(areaLearned, areaTotal),
          after: percentOf(areaLearned + 1, areaTotal),
        },
      },
      course: {
        learned: { before: learnedIds.size, after: learnedIds.size + 1 },
        total: concepts.length,
        percent: {
          before: percentOf(learnedIds.size, concepts.length),
          after: percentOf(learnedIds.size + 1, concepts.length),
        },
      },
      ignored: { blocked: dependents.map(({ concept: blocked }) => ref(blocked)) },
    };
  }

  if (review.concept?.needsReview || action.opens === "review") {
    const inQueue = review.concept?.needsReview ?? true;

    return {
      kind: "review",
      queue: {
        before: review.queueSize,
        after: inQueue ? Math.max(review.queueSize - 1, 0) : review.queueSize,
      },
      score: Math.round(action.score ?? review.concept?.score ?? 0),
      priority: (action.priority ?? review.concept?.priority ?? null) as ReviewPriority | null,
    };
  }

  return {
    kind: "reinforcement",
    mastery: mastery?.percentage ?? 0,
    target: mastery?.target ?? 0,
  };
}

// What comes next -----------------------------------------------------------------

export const NEXT_MIN = 3;
export const NEXT_MAX = 5;

// The concepts that open once the recommendation is completed (path order),
// topped up with the ones that follow on the coach's route until there are at
// least NEXT_MIN, never more than NEXT_MAX.
export function pickNext(input: AdviceInput): NextConcept[] {
  const byId = new Map(input.concepts.map((concept) => [concept.id, concept]));
  const areaTitle = (areaId: string) =>
    input.areas.find((area) => area.id === areaId)?.title ?? areaId;
  const { prerequisites } = relations(input.edges);
  const pendingAfter = (id: string) =>
    [...(prerequisites.get(id) ?? [])].filter(
      (other) => other !== input.action.conceptId && !input.learnedIds.has(other),
    ).length;

  const unlocked = input.learnedIds.has(input.action.conceptId)
    ? []
    : pendingDependents(input)
        .filter(({ pending }) => pending === 0)
        .map(({ concept }) => concept);
  const route = input.routeIds
    .filter((id) => id !== input.action.conceptId && !input.learnedIds.has(id))
    .flatMap((id) => (byId.has(id) ? [byId.get(id) as InsightConcept] : []));

  const picked: { concept: InsightConcept; relation: NextConcept["relation"] }[] =
    unlocked.slice(0, NEXT_MAX).map((concept) => ({ concept, relation: "unlocked" }));
  const seen = new Set(picked.map(({ concept }) => concept.id));

  for (const concept of route) {
    if (picked.length >= NEXT_MIN) {
      break;
    }

    if (!seen.has(concept.id)) {
      seen.add(concept.id);
      picked.push({ concept, relation: "path" });
    }
  }

  return picked.map(({ concept, relation }) => ({
    conceptId: concept.id,
    title: concept.title,
    areaTitle: areaTitle(concept.areaId),
    relation,
    pendingPrerequisites: pendingAfter(concept.id),
  }));
}

// Review risks ----------------------------------------------------------------------

// A freshly studied concept is foreseen as due within about four days, so a
// longer horizon would flag every recent concept; two days flags the ones
// about to need review.
export const RISK_HORIZON_DAYS = 2;
// Share of the learned concepts that are overdue for review.
const MODERATE_PRESSURE_PERCENT = 10;
const HIGH_PRESSURE_PERCENT = 25;

const DAY_MS = 86_400_000;

export interface RiskInput {
  // Concepts due for review now.
  queue: readonly { priority: ReviewPriority }[];
  // Learned concepts with the date the review engine foresees their review.
  reviews: readonly {
    conceptId: string;
    title: string;
    needsReview: boolean;
    nextSuggestedReviewAt: string | null;
  }[];
  learned: number;
  nowMs: number;
}

export function pressureOf(percent: number): ReviewPressure {
  if (percent >= HIGH_PRESSURE_PERCENT) {
    return "high";
  }

  return percent >= MODERATE_PRESSURE_PERCENT ? "moderate" : "low";
}

export function summarizeRisk({ queue, reviews, learned, nowMs }: RiskInput): ReviewRisk {
  const atRisk: RiskConcept[] = reviews
    .flatMap(({ conceptId, title, needsReview, nextSuggestedReviewAt }) => {
      const due = nextSuggestedReviewAt === null ? NaN : Date.parse(nextSuggestedReviewAt);

      if (needsReview || Number.isNaN(due)) {
        return [];
      }

      const dueInDays = Math.max(Math.ceil((due - nowMs) / DAY_MS), 0);

      return dueInDays <= RISK_HORIZON_DAYS ? [{ conceptId, title, dueInDays }] : [];
    })
    .sort((a, b) => a.dueInDays - b.dueInDays || a.title.localeCompare(b.title));
  const pressurePercent = learned === 0 ? 0 : Math.round((queue.length / learned) * 100);

  return {
    clear: queue.length === 0 && atRisk.length === 0,
    overdue: queue.length,
    urgent: queue.filter((item) => item.priority === "urgent").length,
    atRiskCount: atRisk.length,
    atRisk: atRisk.slice(0, 3),
    horizonDays: RISK_HORIZON_DAYS,
    learned,
    pressurePercent,
    pressure: pressureOf(pressurePercent),
  };
}
