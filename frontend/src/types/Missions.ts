import type { CoachAction } from "./Coach";
import type { ReviewPriority, ReviewReason } from "./Review";

// Language-neutral mission data; the wording lives in components/missions/missionText.ts.

export type MissionType = "main" | "review" | "mastery";

// What the learner has to do.
export type MissionGoal =
  | "complete-review"
  | "finish-lesson"
  | "start-lesson"
  | "answer-exercises"
  | "revisit-lesson"
  | "reach-mastery";

// The piece of work that brings a concept closer to mastery.
export type MasteryStep = "exercises" | "video" | "review";

// A mission as it is decided for the day. Only this is persisted: progress,
// titles and rewards are read from the learning services every time.
export interface MissionPlanItem {
  type: MissionType;
  goal: MissionGoal;
  conceptId: string;
  // The recommendation the main mission carries out, as the coach made it.
  action?: CoachAction;
}

export interface MissionPlan {
  main: MissionPlanItem | null;
  review: MissionPlanItem | null;
  mastery: MissionPlanItem | null;
}

export type MissionProgressUnit =
  | "percent"
  | "exercises"
  | "reviews"
  | "steps"
  | "mastery";

export interface MissionProgress {
  done: number;
  total: number;
  // 0-100, capped.
  percent: number;
  unit: MissionProgressUnit;
}

// What finishing the mission is worth. Every figure is an upper bound read from
// the existing models: XP of the exercises not yet earned, mastery points the
// work can still add.
export interface MissionReward {
  xp: number;
  mastery: number;
  // Renews how well the concept is remembered.
  retention: boolean;
  // Moves the learning path forward.
  path: boolean;
  // Reaches the mastery threshold.
  mastered: boolean;
}

export interface Mission {
  type: MissionType;
  goal: MissionGoal;
  conceptId: string;
  title: string;
  areaTitle: string;
  completed: boolean;
  progress: MissionProgress;
  reward: MissionReward;
  opens: "review" | "concept";
  // Exercises still to do, or the percentage of the lesson still to watch.
  remaining: number;
  // The coach's recommendation, for the main mission.
  action: CoachAction | null;
  review: {
    score: number;
    priority: ReviewPriority | null;
    reasons: ReviewReason[];
  } | null;
  mastery: {
    percentage: number;
    target: number;
    step: MasteryStep | null;
    // The exercises left were answered wrong, none is unanswered.
    retry: boolean;
  } | null;
}

export interface DailyMissions {
  // Local day "YYYY-MM-DD".
  day: string;
  main: Mission | null;
  review: Mission | null;
  mastery: Mission | null;
  completedCount: number;
  totalCount: number;
}
