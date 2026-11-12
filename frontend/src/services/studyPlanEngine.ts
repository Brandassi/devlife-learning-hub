import type { ExerciseType } from "../types/Exercise";
import type {
  PlanAction,
  PlanActionKind,
  PlanConcept,
  PlanFact,
  PlanImpact,
  PlanInput,
  PlanMilestone,
  PlanTier,
  PlanTierRank,
  SessionMinutes,
  StudyPlan,
  StudySession,
  WeekGoal,
} from "../types/StudyPlan";
import { REVIEW_CONFIG } from "./reviewScoring";

// The study plan, as pure functions. It turns what the other services already
// measured (review queue, mastery, diagnosis, Mistake Intelligence, progress,
// timeline) into the next actions, with a reason, a time and an impact each.
// It stores nothing and reads no clock: services/studyPlanService.ts gathers
// the input.
//
// Recommendations come from candidates, one per (kind, concept), so nothing is
// ever recommended twice. A candidate gets the first tier that applies:
//   1 overdue-review       a review due by memory or score, the last one not failed
//   2 failed-review        the last review of the concept failed (even if due)
//   3 repeated-mistakes    exercises still wrong after retrying
//   4 low-mastery          mastery under 50% with a mistake or a failed review
//                          on record (a lesson finished with no exercise done
//                          is no evidence of struggling: it is reinforcement)
//   5 unfinished-concept   a lesson in progress, or the next one of the path
//   6 reinforcement        what remains for a concept in between, and the
//                          practice of lessons never practiced
// Concepts are ordered by their best tier, then how bad the evidence is, then
// their place in the path (foundations first). The actions of one concept stay
// together (review, then practice), so a session reads as "do this concept".

export const PLAN_CONFIG = {
  budgets: [15, 30, 45, 60] as const,
  defaultMinutes: 30 as SessionMinutes,
  // Times are rounded up to steps of this many minutes.
  step: 5,
  // What a question or exercise takes, by type, in minutes.
  minutesPerExercise: {
    "multiple-choice": 1,
    "code-reading": 2,
    "code-completion": 1.5,
    "code-challenge": 4,
  } satisfies Record<ExerciseType, number>,
  // Reading the concept again before a review.
  reviewOverheadMinutes: 2,
  // A lesson of unknown length, and the least worth planning of one.
  defaultLessonMinutes: 15,
  minLessonSlice: 5,
  // A concept reviewed this recently is left alone, whatever the engine says.
  reviewCooldownHours: 12,
  // Mastery under this, with something left to do, is "low mastery".
  lowMastery: 50,
  // Review priorities that mean "overdue".
  overduePriorities: ["urgent", "high"],
  // Mastery points an action adds from which its impact is high or medium.
  impactHigh: 25,
  impactMedium: 10,
  // Added to the evidence of a concept in a weak area.
  weakAreaBonus: 6,
  // Sessions per week follow the recent pace, between these.
  minSessionsPerWeek: 3,
  maxSessionsPerWeek: 6,
  // Days without activity that make the plan start gently; active days of the
  // last 7 that make it longer.
  inactiveDays: 7,
  busyActiveDays: 5,
  // The next milestone is the next multiple of this share of the course.
  milestoneStepPercent: 10,
  weekGoalSize: 4,
  goalConcepts: 4,
} as const;

const TIER_RANK: Record<PlanTier, PlanTierRank> = {
  "overdue-review": 1,
  "failed-review": 2,
  "repeated-mistakes": 3,
  "low-mastery": 4,
  "unfinished-concept": 5,
  reinforcement: 6,
};

const KIND_ORDER: Record<PlanActionKind, number> = { review: 0, practice: 1, lesson: 2 };
const PRIORITY_WEIGHT = { urgent: 3, high: 2, medium: 1, low: 0 } as const;
const HOUR_MS = 3_600_000;

function roundUpToStep(minutes: number): number {
  const { step } = PLAN_CONFIG;

  return Math.max(step, Math.ceil(minutes / step) * step);
}

function exerciseMinutes(types: readonly ExerciseType[]): number {
  return types.reduce((total, type) => total + PLAN_CONFIG.minutesPerExercise[type], 0);
}

// Overdue and failed reviews are always high: what they save is the memory of
// what was learned, which mastery points do not measure. Repeated mistakes are
// high from a few points; the rest follows the mastery points they add.
function impactOf(gain: number, rank: PlanTierRank): PlanImpact {
  const { impactHigh, impactMedium } = PLAN_CONFIG;

  if (rank <= 2 || gain >= impactHigh || (rank === 3 && gain >= impactMedium)) {
    return "high";
  }

  return gain >= impactMedium || rank <= 3 ? "medium" : "low";
}

interface Candidate {
  action: PlanAction;
  // How bad the evidence is; only for ordering.
  severity: number;
}

// Candidates -----------------------------------------------------------------------

function weakAreaFact(
  concept: PlanConcept,
  weakAreas: ReadonlyMap<string, { title: string; score: number | null }>,
): PlanFact[] {
  const area = weakAreas.get(concept.areaId);

  return area ? [{ code: "weak-area", text: area.title, a: area.score ?? 0 }] : [];
}

function makeAction(
  concept: PlanConcept,
  kind: PlanActionKind,
  tier: PlanTier,
  details: {
    minutes: number;
    gain: number;
    reasons: PlanFact[];
    count: number;
    focusTopics?: string[];
  },
): PlanAction {
  const rank = TIER_RANK[tier];

  return {
    id: `${kind}:${concept.conceptId}`,
    kind,
    tier,
    rank,
    conceptId: concept.conceptId,
    title: concept.title,
    areaTitle: concept.areaTitle,
    minutes: roundUpToStep(details.minutes),
    impact: impactOf(details.gain, rank),
    gain: Math.round(details.gain * 10) / 10,
    reasons: details.reasons,
    focusTopics: details.focusTopics ?? [],
    count: details.count,
    opens: kind === "review" ? "review" : "concept",
    partial: false,
  };
}

function reviewCandidate(
  concept: PlanConcept,
  nowMs: number,
  area: PlanFact[],
  focusTopics: string[],
): Candidate | null {
  const { review } = concept;
  const cooledDown =
    review.lastReviewedAt === null ||
    nowMs - review.lastReviewedAt >= PLAN_CONFIG.reviewCooldownHours * HOUR_MS;

  if (
    !concept.videoCompleted ||
    !review.reviewable ||
    !review.needsReview ||
    !cooledDown
  ) {
    return null;
  }

  // Overdue: due by memory or score. A review that failed is its own tier (the
  // engine rates it "high" anyway, which would hide it among the overdue).
  const overdue =
    !review.lastFailed &&
    ((PLAN_CONFIG.overduePriorities as readonly string[]).includes(review.priority) ||
      review.reasons.includes("forgotten"));
  const tier: PlanTier = overdue
    ? "overdue-review"
    : review.lastFailed
      ? "failed-review"
      : concept.mastery < PLAN_CONFIG.lowMastery
        ? "low-mastery"
        : "reinforcement";
  const reasons: PlanFact[] = [
    ...(overdue ? [{ code: "review-overdue" as const, a: Math.round(review.score), text: review.priority }] : []),
    ...(review.reasons.includes("forgotten") ? [{ code: "forgotten" as const }] : []),
    ...(review.failed > 0
      ? [{ code: "failed-reviews" as const, a: review.failed, b: review.count }]
      : []),
    ...(concept.practice.answered > 0 && concept.practice.accuracy !== null
      ? [{ code: "accuracy" as const, a: concept.practice.accuracy, b: concept.practice.attempts }]
      : []),
    ...(review.score < REVIEW_CONFIG.threshold && !overdue
      ? [{ code: "low-review-score" as const, a: Math.round(review.score) }]
      : []),
    ...area,
  ];

  return {
    severity:
      (100 - review.score) +
      review.failed * 10 +
      (review.lastFailed ? 12 : 0) +
      PRIORITY_WEIGHT[review.priority] * 5,
    action: makeAction(concept, "review", tier, {
      // Finishing a review adds one to the finished ones: the mastery model's
      // review points shrink with the share of reviews passed.
      gain: concept.gain.review / (review.count + 1),
      minutes:
        PLAN_CONFIG.reviewOverheadMinutes + exerciseMinutes(review.questionTypes),
      reasons,
      count: review.questionTypes.length,
      focusTopics,
    }),
  };
}

function practiceCandidate(
  concept: PlanConcept,
  area: PlanFact[],
  focusTopics: string[],
): Candidate | null {
  const { practice } = concept;
  const engaged =
    concept.videoCompleted || practice.answered > 0 || concept.review.count > 0;

  if (!engaged || practice.todoTypes.length === 0) {
    return null;
  }

  const repeated =
    practice.persistent > 0 ||
    concept.mistakeSignals.includes("repeated-failure") ||
    concept.mistakeSignals.includes("many-attempts-low-accuracy");
  const struggling = practice.wrong > 0 || concept.review.failed > 0;
  const tier: PlanTier = repeated
    ? "repeated-mistakes"
    : concept.mastery < PLAN_CONFIG.lowMastery && struggling
      ? "low-mastery"
      : "reinforcement";
  const unanswered = practice.total - practice.answered;
  const reasons: PlanFact[] = [
    ...(practice.wrong > 0
      ? [{ code: "wrong-exercises" as const, a: practice.wrong, b: practice.answered }]
      : []),
    ...(practice.persistent > 0
      ? [{ code: "persistent-wrong" as const, a: practice.persistent }]
      : []),
    ...(practice.accuracy !== null && practice.wrong > 0
      ? [{ code: "accuracy" as const, a: practice.accuracy, b: practice.attempts }]
      : []),
    ...(unanswered > 0 ? [{ code: "unanswered-exercises" as const, a: unanswered }] : []),
    ...(concept.mastery < PLAN_CONFIG.lowMastery
      ? [{ code: "low-mastery" as const, a: concept.mastery }]
      : []),
    ...area,
  ];

  return {
    severity:
      practice.wrong * 10 +
      practice.persistent * 6 +
      Math.max(0, practice.attempts - practice.answered) * 3 +
      Math.round((100 - concept.mastery) / 10),
    action: makeAction(concept, "practice", tier, {
      // Doing every exercise left closes the mastery model's practice gap.
      gain: concept.gain.practice,
      minutes: exerciseMinutes(practice.todoTypes),
      reasons,
      count: practice.todoTypes.length,
      focusTopics,
    }),
  };
}

function lessonCandidate(
  concept: PlanConcept,
  nextConceptId: string | null,
  area: PlanFact[],
): Candidate | null {
  if (concept.videoCompleted || concept.gain.video <= 0) {
    return null;
  }

  const length = concept.lessonMinutes > 0 ? concept.lessonMinutes : PLAN_CONFIG.defaultLessonMinutes;
  const started = concept.status === "IN_PROGRESS" && concept.watchedPercent > 0;

  if (!started && concept.conceptId !== nextConceptId) {
    return null;
  }

  const remaining = started ? length * (1 - concept.watchedPercent / 100) : length;
  const reasons: PlanFact[] = started
    ? [
        { code: "lesson-progress", a: Math.round(concept.watchedPercent) },
        { code: "lesson-remaining", a: Math.ceil(remaining) },
        ...area,
      ]
    : [{ code: "next-lesson" }, { code: "lesson-remaining", a: Math.ceil(remaining) }, ...area];

  return {
    // A lesson in progress is evidence of intent; the next one is the weakest.
    severity: started ? concept.watchedPercent / 10 : 0,
    action: makeAction(concept, "lesson", "unfinished-concept", {
      gain: concept.gain.video,
      minutes: remaining,
      reasons,
      count: 0,
    }),
  };
}

// A concept already mastered is never recommended: there is no study value left.
function candidatesOf(
  concept: PlanConcept,
  input: PlanInput,
  weakAreas: ReadonlyMap<string, { title: string; score: number | null }>,
): Candidate[] {
  if (concept.masteryStatus === "MASTERED") {
    return [];
  }

  const area = weakAreaFact(concept, weakAreas);
  const bonus = area.length > 0 ? PLAN_CONFIG.weakAreaBonus : 0;
  const found = [
    reviewCandidate(concept, input.nowMs, area, concept.difficulties),
    practiceCandidate(concept, area, concept.difficulties),
    lessonCandidate(concept, input.nextConceptId, area),
  ];

  return found.flatMap((candidate) =>
    candidate ? [{ ...candidate, severity: candidate.severity + bonus }] : [],
  );
}

// Order --------------------------------------------------------------------------------

// Concepts by their best tier, the worse evidence first, then path order; the
// actions of a concept stay together, review before practice before lesson.
function rank(candidates: Candidate[], order: ReadonlyMap<string, number>): PlanAction[] {
  const bundles = new Map<string, Candidate[]>();
  const seen = new Set<string>();

  for (const candidate of candidates) {
    // An action is never recommended twice.
    if (seen.has(candidate.action.id)) {
      continue;
    }

    seen.add(candidate.action.id);

    const list = bundles.get(candidate.action.conceptId) ?? [];

    list.push(candidate);
    bundles.set(candidate.action.conceptId, list);
  }

  return [...bundles.entries()]
    .map(([conceptId, list]) => ({
      conceptId,
      tier: Math.min(...list.map(({ action }) => action.rank)),
      severity: Math.max(...list.map(({ severity }) => severity)),
      list,
    }))
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        b.severity - a.severity ||
        (order.get(a.conceptId) ?? 0) - (order.get(b.conceptId) ?? 0),
    )
    .flatMap(({ list }) =>
      list
        .map(({ action }) => action)
        .sort((a, b) => a.rank - b.rank || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]),
    );
}

// Sessions ---------------------------------------------------------------------------

// Fills the minutes with the ranked actions: one that does not fit is skipped
// (a smaller one further down may), except a lesson, of which a part is planned.
function fill(ranked: readonly PlanAction[], minutes: number, skip: ReadonlySet<string> = new Set()) {
  const picked: PlanAction[] = [];
  let used = 0;

  for (const action of ranked) {
    const left = minutes - used;

    if (left < PLAN_CONFIG.step) {
      break;
    }

    if (skip.has(action.id)) {
      continue;
    }

    if (action.minutes <= left) {
      picked.push(action);
      used += action.minutes;
    } else if (action.kind === "lesson" && left >= PLAN_CONFIG.minLessonSlice) {
      const slice = Math.floor(left / PLAN_CONFIG.step) * PLAN_CONFIG.step;

      picked.push({
        ...action,
        minutes: slice,
        gain: Math.round(((action.gain * slice) / action.minutes) * 10) / 10,
        partial: true,
      });
      used += slice;
    }
  }

  return { picked, used };
}

function buildSession(
  ranked: readonly PlanAction[],
  minutes: SessionMinutes,
  totalConcepts: number,
): StudySession {
  const { picked, used } = fill(ranked, minutes);
  const gain = picked.reduce((total, action) => total + action.gain, 0);

  return {
    minutes,
    usedMinutes: used,
    actions: picked,
    gain: Math.round(gain),
    averageMasteryGain: totalConcepts === 0 ? 0 : Math.round((gain / totalConcepts) * 10) / 10,
  };
}

function recommendedMinutes(input: PlanInput, workMinutes: number): SessionMinutes {
  const { activity } = input;
  const { budgets, inactiveDays, busyActiveDays } = PLAN_CONFIG;
  let wanted: SessionMinutes = PLAN_CONFIG.defaultMinutes;

  if (activity.daysSinceActivity !== null && activity.daysSinceActivity >= inactiveDays) {
    wanted = 15;
  } else if (activity.activeDays7 >= busyActiveDays) {
    wanted = 45;
  }

  // No point in a session longer than the work there is.
  const fitting = budgets.filter((budget) => budget <= Math.max(budgets[0], workMinutes));

  return [...fitting].reverse().find((budget) => budget <= wanted) ?? budgets[0];
}

// Week -----------------------------------------------------------------------------------

function goalOf(action: PlanAction): WeekGoal["id"] {
  if (action.kind === "review") {
    return "reviews";
  }

  if (action.kind === "lesson") {
    return "lessons";
  }

  return action.tier === "repeated-mistakes" ? "mistakes" : "practice";
}

const IMPACT_ORDER: Record<PlanImpact, number> = { high: 2, medium: 1, low: 0 };

function buildGoals(actions: readonly PlanAction[]): WeekGoal[] {
  const goals = new Map<WeekGoal["id"], WeekGoal>();

  for (const action of actions) {
    const id = goalOf(action);
    const goal =
      goals.get(id) ?? { id, count: 0, minutes: 0, gain: 0, impact: "low" as PlanImpact, concepts: [] };

    goal.count += 1;
    goal.minutes += action.minutes;
    goal.gain += action.gain;
    goal.impact = IMPACT_ORDER[action.impact] > IMPACT_ORDER[goal.impact] ? action.impact : goal.impact;

    if (!goal.concepts.includes(action.title)) {
      goal.concepts.push(action.title);
    }

    goals.set(id, goal);
  }

  return [...goals.values()]
    .map((goal) => ({ ...goal, gain: Math.round(goal.gain) }))
    .sort((a, b) => b.gain - a.gain)
    .slice(0, PLAN_CONFIG.weekGoalSize);
}

// Milestone ----------------------------------------------------------------------------------

function buildMilestone(
  input: PlanInput,
  planned: readonly PlanAction[],
): PlanMilestone {
  const { concepts, activity } = input;
  const total = concepts.length;
  const completed = concepts.filter((concept) => concept.videoCompleted).length;
  const percent = total === 0 ? 0 : (completed / total) * 100;
  const { milestoneStepPercent: step } = PLAN_CONFIG;
  const targetPercent = Math.min(100, (Math.floor(percent / step) + 1) * step);
  const targetConcepts = Math.min(total, Math.ceil((total * targetPercent) / 100));
  const remaining = Math.max(0, targetConcepts - completed);
  const perDay =
    activity.conceptsLast7 > 0
      ? activity.conceptsLast7 / 7
      : activity.conceptsLast30 > 0
        ? activity.conceptsLast30 / 30
        : 0;

  const gains = new Map<string, number>();
  const areaGain = new Map<string, number>();
  const kindGain = new Map<PlanActionKind, number>();

  for (const action of planned) {
    gains.set(action.conceptId, (gains.get(action.conceptId) ?? 0) + action.gain);
    areaGain.set(action.areaTitle, (areaGain.get(action.areaTitle) ?? 0) + action.gain);
    kindGain.set(action.kind, (kindGain.get(action.kind) ?? 0) + action.gain);
  }

  const top = <K,>(map: Map<K, number>): K | null =>
    [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const projected = concepts.map((concept) =>
    Math.min(100, concept.mastery + (gains.get(concept.conceptId) ?? 0)),
  );
  const average = (values: readonly number[]) =>
    values.length === 0 ? 0 : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const mastered = concepts.filter((concept) => concept.masteryStatus === "MASTERED").length;
  const crossing = concepts.filter(
    (concept, index) =>
      concept.masteryStatus !== "MASTERED" && projected[index] >= concept.masteryTarget,
  ).length;
  const byGain = [...gains.entries()].sort((a, b) => b[1] - a[1]);
  const title = new Map(concepts.map((concept) => [concept.conceptId, concept.title]));

  return {
    completedConcepts: completed,
    totalConcepts: total,
    targetPercent,
    targetConcepts,
    remainingConcepts: remaining,
    paceConceptsPerWeek: perDay > 0 ? Math.round(perDay * 7 * 10) / 10 : null,
    etaDays: perDay > 0 && remaining > 0 ? Math.ceil(remaining / perDay) : null,
    averageMastery: average(concepts.map((concept) => concept.mastery)),
    projectedMastery: average(projected),
    masteredConcepts: mastered,
    projectedMastered: mastered + crossing,
    focus: {
      kind: top(kindGain),
      areaTitle: top(areaGain),
      concepts: byGain
        .slice(0, PLAN_CONFIG.goalConcepts)
        .map(([conceptId]) => title.get(conceptId) ?? conceptId),
    },
  };
}

// Whole plan -----------------------------------------------------------------------------------

export function buildStudyPlan(input: PlanInput): StudyPlan {
  const weakAreas = new Map(
    input.weakAreas.map((area) => [area.areaId, { title: area.title, score: area.score }]),
  );
  const order = new Map(input.concepts.map((concept) => [concept.conceptId, concept.order]));
  const ranked = rank(
    input.concepts.flatMap((concept) => candidatesOf(concept, input, weakAreas)),
    order,
  );
  const total = input.concepts.length;
  const workMinutes = ranked.reduce((sum, action) => sum + action.minutes, 0);
  const recommended = recommendedMinutes(input, workMinutes);
  const sessions = PLAN_CONFIG.budgets.map((minutes) => buildSession(ranked, minutes, total));
  const session = sessions.find(({ minutes }) => minutes === recommended) ?? sessions[0];

  // The rest of the week: what comes after today's session, within the minutes
  // the recent pace leaves.
  const sessionsPerWeek = Math.min(
    PLAN_CONFIG.maxSessionsPerWeek,
    Math.max(PLAN_CONFIG.minSessionsPerWeek, input.activity.activeDays7),
  );
  const capacity = sessionsPerWeek * recommended;
  const todayIds = new Set(session.actions.map(({ id }) => id));
  const week = fill(ranked, Math.max(0, capacity - session.usedMinutes), todayIds);
  const planned = [...session.actions, ...week.picked];

  return {
    hasWork: ranked.length > 0,
    recommendedMinutes: recommended,
    sessions,
    today: {
      minutes: recommended,
      session,
      overdueReviews: ranked.filter(({ tier }) => tier === "overdue-review").length,
      failedReviews: ranked.filter(({ tier }) => tier === "failed-review").length,
      repeatedMistakes: ranked.filter(({ tier }) => tier === "repeated-mistakes").length,
    },
    week: {
      sessionsPerWeek,
      capacityMinutes: capacity,
      goals: buildGoals(week.picked),
    },
    milestone: buildMilestone(input, planned),
    ranked,
    activity: input.activity,
  };
}

