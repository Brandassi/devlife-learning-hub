import type { AreaPerformance, XPAnalytics } from "../types/Analytics";
import type { ConceptStatus } from "../types/Concept";
import type {
  AreaInsight,
  CompletionForecast,
  ConceptInsight,
  ForecastConfidence,
  LearningInsights,
  LearningVelocity,
  NextConceptRecommendation,
  ReviewTargetRecommendation,
  VelocityTrend,
} from "../types/Insights";
import type { ReviewQueueItem } from "../types/Review";

// Learning insights: a read-only interpretation of what the other engines
// already measure (mastery, review, XP, practice, areas). Nothing here is
// stored and nothing reads the stores directly: the analytics service gathers
// the inputs and this module only decides what they mean.

export interface InsightsInput {
  // In learning-path order, which breaks every tie.
  concepts: ConceptInsight[];
  areas: AreaPerformance[];
  xp: XPAnalytics;
  // Local day ("YYYY-MM-DD") of the latest attempt of every answered exercise.
  exerciseDays: string[];
  currentConcept: {
    conceptId: string;
    status: ConceptStatus;
    watchedPercent: number;
  } | null;
  reviewQueue: ReviewQueueItem[];
}

const WINDOW_DAYS = 14;
const HALF_WINDOW = WINDOW_DAYS / 2;
const MIN_OBSERVED_DAYS = 7;
// A date further away than this says nothing useful about the pace.
const MAX_FORECAST_DAYS = 365 * 2;
// Weekly XP that moves less than this between two weeks counts as steady.
const TREND_TOLERANCE = 0.15;

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function oneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function toLocalDay(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseLocalDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date);
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (parseLocalDay(to).getTime() - parseLocalDay(from).getTime()) / 86_400_000,
  );
}

function addDays(day: string, days: number): string {
  const date = parseLocalDay(day);

  date.setDate(date.getDate() + days);

  return toLocalDay(date);
}

// Concepts -------------------------------------------------------------------

// The strongest concept has the highest mastery; review score, XP and the
// path order break ties. Concepts with no mastery yet cannot be strong.
function pickStrongestConcept(concepts: ConceptInsight[]): ConceptInsight | null {
  const candidates = concepts
    .map((concept, order) => ({ concept, order }))
    .filter(({ concept }) => concept.percentage > 0);

  candidates.sort(
    (a, b) =>
      b.concept.percentage - a.concept.percentage ||
      (b.concept.reviewScore ?? 0) - (a.concept.reviewScore ?? 0) ||
      b.concept.xpEarned - a.concept.xpEarned ||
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
    xpEarned: area.xpEarned,
    xpAvailable: area.xpAvailable,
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

// Velocity and forecast --------------------------------------------------------

interface Pace {
  velocity: LearningVelocity;
  xpPerDay: number;
}

// The pace comes from the XP and exercises of the last 14 days. Few days of
// history are never stretched into a high pace: at least a week is assumed.
function measurePace(input: InsightsInput): Pace {
  const { recentDays } = input.xp;
  const window = new Set(recentDays.map((day) => day.date));
  const exerciseDays = input.exerciseDays.filter((day) => window.has(day));
  const activeDates = new Set([
    ...recentDays.filter((day) => day.xp > 0).map((day) => day.date),
    ...exerciseDays,
  ]);
  const firstActive = recentDays.find((day) => activeDates.has(day.date));
  const today = recentDays[recentDays.length - 1]?.date;
  const observedDays =
    firstActive && today
      ? Math.min(
          WINDOW_DAYS,
          Math.max(MIN_OBSERVED_DAYS, daysBetween(firstActive.date, today) + 1),
        )
      : MIN_OBSERVED_DAYS;

  const windowXP = sum(recentDays.map((day) => day.xp));
  const xpLast7Days = sum(recentDays.slice(HALF_WINDOW).map((day) => day.xp));
  const xpPrevious7Days = sum(
    recentDays.slice(0, HALF_WINDOW).map((day) => day.xp),
  );
  const xpPerDay = windowXP / observedDays;

  let trend: VelocityTrend = "steady";

  if (xpLast7Days === 0 && xpPrevious7Days === 0) {
    trend = "none";
  } else if (xpLast7Days > xpPrevious7Days * (1 + TREND_TOLERANCE)) {
    trend = "up";
  } else if (xpLast7Days < xpPrevious7Days * (1 - TREND_TOLERANCE)) {
    trend = "down";
  }

  return {
    xpPerDay,
    velocity: {
      observedDays,
      xpPerWeek: oneDecimal(xpPerDay * 7),
      exercisesPerWeek: oneDecimal((exerciseDays.length / observedDays) * 7),
      activeDays: activeDates.size,
      xpLast7Days,
      xpPrevious7Days,
      trend,
    },
  };
}

function toConfidence(activeDays: number): ForecastConfidence {
  if (activeDays >= 5) {
    return "high";
  }

  return activeDays >= 3 ? "medium" : "low";
}

// The course ends when the whole exercise bank is done, the only part of the
// progress that carries dates. The remaining XP is spent at the current pace.
function forecastCompletion(input: InsightsInput, pace: Pace): CompletionForecast {
  const { totalXP, maxXP, bankPercent, recentDays } = input.xp;
  const remainingXP = Math.max(maxXP - totalXP, 0);
  const base = {
    confidence: toConfidence(pace.velocity.activeDays),
    totalXP,
    maxXP,
    remainingXP,
    completionPercent: bankPercent,
    xpPerDay: oneDecimal(pace.xpPerDay),
  };

  if (maxXP > 0 && remainingXP === 0) {
    return { ...base, status: "complete", daysRemaining: 0, estimatedDate: null };
  }

  if (pace.xpPerDay <= 0) {
    return { ...base, status: "unknown", daysRemaining: null, estimatedDate: null };
  }

  const daysRemaining = Math.ceil(remainingXP / pace.xpPerDay);
  const today = recentDays[recentDays.length - 1]?.date;

  if (daysRemaining > MAX_FORECAST_DAYS || !today) {
    return { ...base, status: "far", daysRemaining, estimatedDate: null };
  }

  return {
    ...base,
    status: "projected",
    daysRemaining,
    estimatedDate: addDays(today, daysRemaining),
  };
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
  const pace = measurePace(input);

  return {
    strongestConcept: strongest,
    weakestConcept: weakestOther,
    strongestArea,
    weakestArea,
    nextConcept: recommendNextConcept(input),
    reviewTarget: recommendReviewTarget(input, weakest),
    velocity: pace.velocity,
    forecast: forecastCompletion(input, pace),
  };
}
