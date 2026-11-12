import type { ExplainedCoachAction, LearningCoach, WeekBaseline } from "../types/Coach";
import type { AnalyticsDashboard } from "../types/Analytics";
import {
  buildLearningRoute,
  buildWeeklyGoal,
  chooseNextAction,
  createWeekBaseline,
  getWeekStart,
  resolveFocus,
} from "./coachEngine";
import type { CoachConcept } from "./coachEngine";
import { getAnalyticsDashboard } from "./analyticsService";
import { explainAction } from "./coachExplanation";
import {
  concepts as generatedConcepts,
  knowledgeAreas as generatedAreas,
  prerequisiteEdges,
} from "./generatedData";
import { getConceptPracticeStats } from "./practiceService";
import { getProgressSnapshot, getVideoProgress } from "./progressService";
import {
  countReviewsSince,
  getConceptReview,
  getReviewQueue,
} from "./reviewService";

// The learning coach turns analytics into actions. It owns no learning data:
// progress, review, XP, mastery and insights are read from their services (the
// analytics dashboard already combines them) and coachEngine decides what they
// mean. The only thing it stores is the weekly baseline, so the weekly goal
// keeps its targets and knows which concepts were learned during the week.

const STORAGE_KEY = "devlife.coach.v1";
const STORAGE_VERSION = 1;

interface StoredCoach {
  version: typeof STORAGE_VERSION;
  week: WeekBaseline;
}

const areaTitleById = new Map(generatedAreas.map((area) => [area.id, area.title]));

let baseline: WeekBaseline | null = null;

function isBaseline(value: unknown): value is WeekBaseline {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const { weekStart, completedIds, targets } = value as Partial<WeekBaseline>;

  return (
    typeof weekStart === "string" &&
    Array.isArray(completedIds) &&
    completedIds.every((id) => typeof id === "string") &&
    typeof targets === "object" &&
    targets !== null &&
    [targets.xp, targets.reviews, targets.concepts].every(
      (target) => typeof target === "number" && Number.isFinite(target),
    )
  );
}

function readBaseline(): WeekBaseline | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredCoach> | null =
      raw === null ? null : JSON.parse(raw);

    return stored?.version === STORAGE_VERSION && isBaseline(stored.week)
      ? stored.week
      : null;
  } catch {
    // Unavailable storage or corrupted JSON: a new week baseline is created.
    return null;
  }
}

function writeBaseline(week: WeekBaseline): void {
  try {
    const stored: StoredCoach = { version: STORAGE_VERSION, week };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: the baseline still holds for this session.
  }
}

// Computes the coach for the current state of the learner. A page that already
// has the analytics dashboard passes it, so nothing is calculated twice.
export function getLearningCoach(
  now: Date = new Date(),
  dashboard: AnalyticsDashboard = getAnalyticsDashboard(),
): LearningCoach {
  const { insights, xp } = dashboard;
  const snapshot = getProgressSnapshot();
  const reviewQueue = getReviewQueue();

  const concepts: CoachConcept[] = generatedConcepts.map((concept) => ({
    id: concept.id,
    title: concept.title,
    areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
    status: snapshot.statusById.get(concept.id) ?? "NOT_STARTED",
  }));
  const watchedPercentById = new Map(
    concepts.flatMap(({ id, status }) =>
      status === "IN_PROGRESS"
        ? [[id, getVideoProgress(id)?.watchedPercent ?? 0] as const]
        : [],
    ),
  );
  const focus = resolveFocus({
    concepts,
    currentConceptId: snapshot.currentConceptId,
    watchedPercentById,
  });

  const weekStart = getWeekStart(now);

  if (baseline?.weekStart !== weekStart) {
    const stored = readBaseline();

    baseline =
      stored?.weekStart === weekStart
        ? stored
        : createWeekBaseline({
            weekStart,
            completedIds: snapshot.completedIds,
            xpPerWeek: insights.velocity.xpPerWeek,
            maxXP: xp.maxXP,
            totalXP: xp.totalXP,
            reviewQueueSize: reviewQueue.length,
            pendingConcepts: concepts.length - snapshot.completedIds.size,
          });

    if (stored?.weekStart !== weekStart) {
      writeBaseline(baseline);
    }
  }

  const [year, month, day] = weekStart.split("-").map(Number);
  const route = buildLearningRoute({
    concepts,
    edges: prerequisiteEdges,
    completedIds: snapshot.completedIds,
    focus,
  });
  const chosen = chooseNextAction({
    focus,
    watchedPercentById,
    reviewQueue,
    insights,
  });
  let action: ExplainedCoachAction | null = null;

  if (chosen) {
    const practice = getConceptPracticeStats(chosen.conceptId);
    const review = getConceptReview(chosen.conceptId, now.getTime());

    action = {
      ...chosen,
      why: explainAction(chosen, {
        now,
        review,
        exercises: {
          total: practice.totalExercises,
          completed: practice.completedExercises,
        },
        prerequisites:
          route.current?.conceptId === chosen.conceptId
            ? {
                total: prerequisiteEdges.filter(
                  (edge) =>
                    edge.target === chosen.conceptId &&
                    edge.source !== chosen.conceptId,
                ).length,
                unmet: route.current.unmetPrerequisites,
              }
            : null,
      }),
    };
  }

  return {
    action,
    route,
    weeklyGoal: buildWeeklyGoal({
      baseline,
      now,
      xpDays: xp.recentDays,
      reviewsThisWeek: countReviewsSince(new Date(year, month - 1, day).getTime()),
      completedIds: snapshot.completedIds,
    }),
  };
}

// Fixes the week's targets as soon as the app opens, so concepts learned
// before the Home page is first visited still count for the week.
export function startWeeklyTracking(): void {
  getLearningCoach();
}
