import type {
  CoachAction,
  CoachActionKind,
  ExplainedCoachAction,
  LearningCoach,
} from "../types/Coach";
import type { ConceptReview } from "../types/Review";
import type {
  DailyMissions,
  Mission,
  MissionGoal,
  MissionPlan,
  MissionPlanItem,
  MissionType,
} from "../types/Missions";
import {
  buildReward,
  evaluateMission,
  planMissions,
} from "./missionEngine";
import type { ConceptWork, MasteryCandidate } from "./missionEngine";
import { concepts as generatedConcepts, knowledgeAreas } from "./generatedData";
import { getLearningCoach } from "./learningCoachService";
import { getMasteryGap } from "./masteryService";
import { getConceptPracticeStats } from "./practiceService";
import {
  getConceptReview,
  getReviewQuestions,
  getReviewQueue,
} from "./reviewService";
import { getVideoProgress } from "./progressService";
import { getVideoUrl } from "./videoService";
import { getConceptXP, toLocalDay } from "./xpService";

// The daily missions turn the coach's recommendation into three pieces of work
// for the day. Like the coach, they own no learning data: progress, review,
// mastery, XP and analytics are read from their services, and missionEngine
// decides what they mean. The only thing stored is the day's plan (which
// concept each mission is about), so a mission stays on the screen, completed,
// after the coach has moved on.

const STORAGE_KEY = "devlife.missions.v1";
const STORAGE_VERSION = 1;

interface StoredMissions {
  version: typeof STORAGE_VERSION;
  day: string;
  plan: MissionPlan;
}

const conceptById = new Map(generatedConcepts.map((concept) => [concept.id, concept]));
const areaTitleById = new Map(knowledgeAreas.map((area) => [area.id, area.title]));

const goals: readonly MissionGoal[] = [
  "complete-review",
  "finish-lesson",
  "start-lesson",
  "answer-exercises",
  "revisit-lesson",
  "reach-mastery",
];
const actionKinds: readonly CoachActionKind[] = [
  "urgent-review",
  "in-progress-concept",
  "next-concept",
  "reinforce-concept",
];

let cached: { day: string; plan: MissionPlan } | null = null;

const emptyPlan = (): MissionPlan => ({ main: null, review: null, mastery: null });

function toItem(value: unknown, type: MissionType): MissionPlanItem | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const { goal, conceptId, action } = value as Partial<MissionPlanItem>;

  if (
    typeof conceptId !== "string" ||
    !conceptById.has(conceptId) ||
    !goals.includes(goal as MissionGoal) ||
    (type === "main" &&
      (typeof action !== "object" ||
        action === null ||
        action.conceptId !== conceptId ||
        !actionKinds.includes(action.kind)))
  ) {
    return null;
  }

  return { type, goal: goal as MissionGoal, conceptId, action };
}

function readPlan(day: string): MissionPlan {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<StoredMissions> | null =
      raw === null ? null : JSON.parse(raw);

    if (stored?.version === STORAGE_VERSION && stored.day === day) {
      const plan = stored.plan as Partial<Record<MissionType, unknown>> | undefined;

      return {
        main: toItem(plan?.main, "main"),
        review: toItem(plan?.review, "review"),
        mastery: toItem(plan?.mastery, "mastery"),
      };
    }
  } catch {
    // Unavailable storage or corrupted JSON: the day starts with a new plan.
  }

  return emptyPlan();
}

function writePlan(day: string, plan: MissionPlan): void {
  try {
    const stored: StoredMissions = { version: STORAGE_VERSION, day, plan };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: the plan still holds for this session.
  }
}

// The plan keeps the recommendation, not the facts that explained it.
function toCoachAction(action: ExplainedCoachAction | null): CoachAction | null {
  if (!action) {
    return null;
  }

  const {
    kind,
    rank,
    conceptId,
    title,
    areaTitle,
    opens,
    priority,
    reasons,
    score,
    watchedPercent,
    queueSize,
  } = action;

  return {
    kind,
    rank,
    conceptId,
    title,
    areaTitle,
    opens,
    priority,
    reasons,
    score,
    watchedPercent,
    queueSize,
  };
}

function startOfDay(day: string): number {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date).getTime();
}

function isSince(iso: string | null, sinceMs: number): boolean {
  return iso !== null && Date.parse(iso) >= sinceMs;
}

function readWork(
  conceptId: string,
  dayStartMs: number,
  review: ConceptReview = getConceptReview(conceptId),
): ConceptWork {
  const practice = getConceptPracticeStats(conceptId);

  return {
    hasVideo: getVideoUrl(conceptId) !== null,
    videoCompleted: review.videoCompleted,
    watchedPercent: getVideoProgress(conceptId)?.watchedPercent ?? 0,
    totalExercises: practice.totalExercises,
    answeredExercises: practice.completedExercises,
    reviewable: review.reviewable,
    reviewedToday: isSince(review.lastReviewedAt, dayStartMs),
    interactedToday: isSince(review.lastInteractionAt, dayStartMs),
  };
}

function readMasteryCandidates(): MasteryCandidate[] {
  return generatedConcepts.map(({ id }) => ({
    ...getMasteryGap(id),
    reviewable: getReviewQuestions(id).length > 0,
  }));
}

function buildMission(item: MissionPlanItem, dayStartMs: number): Mission {
  const concept = conceptById.get(item.conceptId);
  const review = getConceptReview(item.conceptId);
  const work = readWork(item.conceptId, dayStartMs, review);
  const gap = getMasteryGap(item.conceptId);
  const { completed, progress, remaining, step } = evaluateMission(item, work, {
    ...gap,
    reviewable: work.reviewable,
  });
  const xp = getConceptXP(item.conceptId);

  return {
    type: item.type,
    goal: item.goal,
    conceptId: item.conceptId,
    title: concept?.title ?? item.conceptId,
    areaTitle: areaTitleById.get(concept?.areaId ?? "") ?? concept?.areaId ?? "",
    completed,
    progress,
    reward: buildReward(item.goal, step, gap, xp.available - xp.earned),
    opens: item.goal === "complete-review" ? "review" : "concept",
    remaining,
    action: item.action ?? null,
    review:
      item.goal === "complete-review"
        ? {
            score: Math.round(review.score),
            priority: review.needsReview ? review.priority : null,
            reasons: review.reasons,
          }
        : null,
    mastery:
      item.goal === "reach-mastery"
        ? {
            percentage: gap.percentage,
            target: gap.target,
            step,
            retry: gap.unanswered === 0,
          }
        : null,
  };
}

// The missions of the day. A page that already has the coach passes it, so
// nothing is calculated twice.
export function getDailyMissions(
  now: Date = new Date(),
  coach: LearningCoach = getLearningCoach(now),
): DailyMissions {
  const day = toLocalDay(now);
  const dayStartMs = startOfDay(day);

  if (cached?.day !== day) {
    cached = { day, plan: readPlan(day) };
  }

  let { plan } = cached;

  if (!plan.main || !plan.review || !plan.mastery) {
    const next = planMissions(
      {
        action: toCoachAction(coach.action),
        workOf: (conceptId) => readWork(conceptId, dayStartMs),
        reviewQueue: getReviewQueue(),
        masteryCandidates: readMasteryCandidates,
        dayStartMs,
      },
      plan,
    );

    if (
      next.main !== plan.main ||
      next.review !== plan.review ||
      next.mastery !== plan.mastery
    ) {
      plan = next;
      cached = { day, plan };
      writePlan(day, plan);
    }
  }

  const [main, review, mastery] = [plan.main, plan.review, plan.mastery].map(
    (item) => (item ? buildMission(item, dayStartMs) : null),
  );
  const missions = [main, review, mastery].filter((mission) => mission !== null);

  return {
    day,
    main,
    review,
    mastery,
    completedCount: missions.filter((mission) => mission.completed).length,
    totalCount: missions.length,
  };
}

// Fixes the day's missions as soon as the app opens, so the plan reflects the
// state the day started from, not the first visit to the Home page.
export function startDailyMissions(): void {
  getDailyMissions();
}
