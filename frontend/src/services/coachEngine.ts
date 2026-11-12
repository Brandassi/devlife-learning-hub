import type { ConceptStatus } from "../types/Concept";
import type {
  CoachAction,
  LearningRoute,
  RouteStep,
  WeekBaseline,
  WeeklyGoal,
  WeeklyGoalItem,
  WeeklyTargets,
} from "../types/Coach";
import type { GraphEdge } from "../types/Graph";
import type { LearningInsights } from "../types/Insights";
import type { ReviewQueueItem } from "../types/Review";

// The coach's decisions, as pure functions: they only interpret what the
// other engines (progress, review, XP, analytics, insights) already measured.
// services/learningCoachService.ts gathers those inputs and persists the
// weekly baseline.

export interface CoachConcept {
  id: string;
  title: string;
  areaTitle: string;
  status: ConceptStatus;
}

// Priority engine -------------------------------------------------------------

interface FocusInput {
  // In learning-path order, which breaks every tie.
  concepts: CoachConcept[];
  // The progress engine's current concept (what is being watched, or the
  // first not completed).
  currentConceptId: string | null;
  watchedPercentById: ReadonlyMap<string, number>;
}

// The concept the learner should be on. A lesson already started comes first:
// the one being watched, otherwise the furthest one. Without any, the first
// concept of the path that is not completed yet.
export function resolveFocus({
  concepts,
  currentConceptId,
  watchedPercentById,
}: FocusInput): CoachConcept | null {
  const current = concepts.find((concept) => concept.id === currentConceptId);

  if (current?.status === "IN_PROGRESS") {
    return current;
  }

  const furthest = concepts
    .map((concept, order) => ({ concept, order }))
    .filter(({ concept }) => concept.status === "IN_PROGRESS")
    .sort(
      (a, b) =>
        (watchedPercentById.get(b.concept.id) ?? 0) -
          (watchedPercentById.get(a.concept.id) ?? 0) || a.order - b.order,
    )[0];

  return furthest?.concept ?? current ?? null;
}

interface ActionInput {
  focus: CoachConcept | null;
  watchedPercentById: ReadonlyMap<string, number>;
  reviewQueue: ReviewQueueItem[];
  insights: LearningInsights;
}

// One primary recommendation, by fixed priority:
//   1. urgent review      a due concept the review engine rates "urgent"
//   2. in-progress        a lesson already started
//   3. next concept       the next one of the learning path
//   4. reinforcement      the review target of the insights: a due review, or
//                         else the weakest concept not mastered yet
// The first rule that applies wins; nothing applies once everything is done.
export function chooseNextAction({
  focus,
  watchedPercentById,
  reviewQueue,
  insights,
}: ActionInput): CoachAction | null {
  const urgent = reviewQueue.find((item) => item.priority === "urgent");

  if (urgent) {
    return {
      kind: "urgent-review",
      rank: 1,
      conceptId: urgent.conceptId,
      title: urgent.title,
      areaTitle: urgent.areaTitle,
      opens: "review",
      priority: urgent.priority,
      reasons: urgent.reasons,
      score: Math.round(urgent.score),
      watchedPercent: null,
      queueSize: reviewQueue.length,
    };
  }

  if (focus) {
    const inProgress = focus.status === "IN_PROGRESS";

    return {
      kind: inProgress ? "in-progress-concept" : "next-concept",
      rank: inProgress ? 2 : 3,
      conceptId: focus.id,
      title: focus.title,
      areaTitle: focus.areaTitle,
      opens: "concept",
      priority: null,
      reasons: [],
      score: null,
      watchedPercent: inProgress
        ? Math.round(watchedPercentById.get(focus.id) ?? 0)
        : null,
      queueSize: reviewQueue.length,
    };
  }

  const target = insights.reviewTarget;

  if (target) {
    return {
      kind: "reinforce-concept",
      rank: 4,
      conceptId: target.conceptId,
      title: target.title,
      areaTitle: target.areaTitle,
      opens: target.kind === "due" ? "review" : "concept",
      priority: target.priority,
      reasons: target.reasons,
      score: target.score,
      watchedPercent: null,
      queueSize: target.queueSize,
    };
  }

  return null;
}

// Learning route ----------------------------------------------------------------

const ROUTE_COMPLETED_SHOWN = 3;
const ROUTE_NEXT_SHOWN = 4;

interface RouteInput {
  concepts: CoachConcept[];
  // Relations of the graph: source is a prerequisite of target.
  edges: GraphEdge[];
  completedIds: ReadonlySet<string>;
  focus: CoachConcept | null;
}

// A guided route over the learning order. The completed concepts are the
// latest of the path, the current one is the focus and the next ones are the
// concepts still pending: those after the focus first, then any skipped one.
// Concepts whose prerequisites are all learned (or are the focus) come before
// the ones still waiting on a prerequisite; the path order breaks every tie.
export function buildLearningRoute({
  concepts,
  edges,
  completedIds,
  focus,
}: RouteInput): LearningRoute {
  const prerequisites = new Map<string, string[]>();

  for (const { source, target } of edges) {
    prerequisites.set(target, [...(prerequisites.get(target) ?? []), source]);
  }

  const toStep = (concept: CoachConcept, role: RouteStep["role"]): RouteStep => ({
    conceptId: concept.id,
    title: concept.title,
    areaTitle: concept.areaTitle,
    status: concept.status,
    role,
    unmetPrerequisites: (prerequisites.get(concept.id) ?? []).filter(
      (id) => id !== concept.id && id !== focus?.id && !completedIds.has(id),
    ).length,
  });

  const completed = concepts.filter((concept) => completedIds.has(concept.id));
  const focusIndex = focus
    ? concepts.findIndex((concept) => concept.id === focus.id)
    : -1;
  const pending = concepts
    .map((concept, order) => ({ concept, order }))
    .filter(
      ({ concept }) =>
        !completedIds.has(concept.id) && concept.id !== focus?.id,
    );
  const ordered = [
    ...pending.filter(({ order }) => order > focusIndex),
    ...pending.filter(({ order }) => order < focusIndex),
  ].map(({ concept }) => toStep(concept, "next"));
  const next = [
    ...ordered.filter((step) => step.unmetPrerequisites === 0),
    ...ordered.filter((step) => step.unmetPrerequisites > 0),
  ].slice(0, ROUTE_NEXT_SHOWN);

  return {
    completed: completed
      .slice(-ROUTE_COMPLETED_SHOWN)
      .map((concept) => toStep(concept, "completed")),
    completedCount: completed.length,
    current: focus ? toStep(focus, "current") : null,
    next,
    remainingCount: Math.max(ordered.length - next.length, 0),
    totalCount: concepts.length,
  };
}

// Weekly goal --------------------------------------------------------------------

const DEFAULT_WEEKLY_XP = 100;
const MIN_WEEKLY_XP = 50;
const MAX_WEEKLY_XP = 500;
// The goal asks for a little more than the recent weekly pace.
const XP_STRETCH = 1.2;
const MAX_WEEKLY_REVIEWS = 5;
const WEEKLY_CONCEPTS = 2;

function toLocalDay(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseLocalDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date);
}

// Weeks run from Monday to Sunday, in local time.
export function getWeekStart(now: Date): string {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sinceMonday = (monday.getDay() + 6) % 7;

  monday.setDate(monday.getDate() - sinceMonday);

  return toLocalDay(monday);
}

export function getWeekEnd(weekStart: string): string {
  const sunday = parseLocalDay(weekStart);

  sunday.setDate(sunday.getDate() + 6);

  return toLocalDay(sunday);
}

interface BaselineInput {
  weekStart: string;
  completedIds: ReadonlySet<string>;
  // Weekly XP pace of the insights (velocity).
  xpPerWeek: number;
  maxXP: number;
  totalXP: number;
  reviewQueueSize: number;
  pendingConcepts: number;
}

// Fixes what the week asks for, from the state the week starts in:
//   XP        120% of the recent weekly pace (100 without history), between 50
//             and 500, and never more than the XP left in the exercise bank
//   reviews   the concepts waiting for review, between 1 and 5; none before
//             any concept is learned
//   concepts  2, or fewer when fewer are left
export function createWeekBaseline(input: BaselineInput): WeekBaseline {
  const remainingXP = Math.max(input.maxXP - input.totalXP, 0);
  const paceXP =
    input.xpPerWeek > 0
      ? Math.min(
          MAX_WEEKLY_XP,
          Math.max(
            MIN_WEEKLY_XP,
            Math.ceil((input.xpPerWeek * XP_STRETCH) / 10) * 10,
          ),
        )
      : DEFAULT_WEEKLY_XP;
  const targets: WeeklyTargets = {
    xp: input.maxXP > 0 ? Math.min(paceXP, remainingXP) : 0,
    reviews:
      input.completedIds.size === 0
        ? 0
        : Math.min(Math.max(input.reviewQueueSize, 1), MAX_WEEKLY_REVIEWS),
    concepts: Math.min(WEEKLY_CONCEPTS, input.pendingConcepts),
  };

  return {
    weekStart: input.weekStart,
    completedIds: [...input.completedIds],
    targets,
  };
}

interface GoalInput {
  baseline: WeekBaseline;
  now: Date;
  // XP per local day, at least from the start of the week.
  xpDays: { date: string; xp: number }[];
  reviewsThisWeek: number;
  completedIds: ReadonlySet<string>;
}

function toItem(target: number, done: number): WeeklyGoalItem {
  return {
    target,
    done,
    percent: target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0,
  };
}

// Progress of the week against its fixed targets. XP and reviews come from
// dated records; a concept counts when it became learned after the baseline.
// The completion is the average of the items that have a target; a week
// without any target (nothing left to do) is complete.
export function buildWeeklyGoal({
  baseline,
  now,
  xpDays,
  reviewsThisWeek,
  completedIds,
}: GoalInput): WeeklyGoal {
  const { targets, weekStart } = baseline;
  const known = new Set(baseline.completedIds);
  const weekEnd = getWeekEnd(weekStart);
  const items = {
    xp: toItem(
      targets.xp,
      xpDays
        .filter((day) => day.date >= weekStart)
        .reduce((total, day) => total + day.xp, 0),
    ),
    reviews: toItem(targets.reviews, reviewsThisWeek),
    concepts: toItem(
      targets.concepts,
      [...completedIds].filter((id) => !known.has(id)).length,
    ),
  };
  const active = Object.values(items).filter((item) => item.target > 0);
  const completionPercent =
    active.length === 0
      ? 100
      : Math.round(
          active.reduce((total, item) => total + item.percent, 0) /
            active.length,
        );
  const today = toLocalDay(now);
  const daysLeft =
    Math.round(
      (parseLocalDay(weekEnd).getTime() - parseLocalDay(today).getTime()) /
        86_400_000,
    ) + 1;

  return {
    weekStart,
    weekEnd,
    daysLeft: Math.max(daysLeft, 0),
    ...items,
    completionPercent,
    achieved: completionPercent >= 100,
  };
}
