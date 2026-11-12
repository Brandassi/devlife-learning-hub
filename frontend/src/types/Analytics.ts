import type { LearningAnalytics } from "./Review";
import type { MasteryStatus } from "./Mastery";
import type { ExerciseType } from "./Exercise";
import type { LearningInsights } from "./Insights";
import type { XPProgress } from "./XP";

export interface XPHistoryDay {
  date: string;
  xp: number;
}

export interface XPAnalytics extends XPProgress {
  // XP the whole exercise bank offers, and how much of it was earned.
  maxXP: number;
  bankPercent: number;
  // Highest level reachable by earning every exercise.
  maxLevel: number;
  // Daily XP of the last days, oldest first, with empty days included.
  recentDays: XPHistoryDay[];
  // XP earned before dates were recorded.
  undatedXP: number;
  datedXP: number;
}

export interface MasteryBandCount {
  label: string;
  count: number;
}

export interface MasteryDistribution {
  total: number;
  byStatus: Record<MasteryStatus, number>;
  bands: MasteryBandCount[];
}

export interface AreaPerformance {
  areaId: string;
  title: string;
  totalConcepts: number;
  masteredConcepts: number;
  // 0-100.
  averageMastery: number;
  // 0-100; null until an exercise of the area is answered.
  practiceAccuracy: number | null;
  exercisesAnswered: number;
  // 0-100; null until a review of the area is completed.
  reviewAccuracy: number | null;
  reviewsCompleted: number;
  xpEarned: number;
  xpAvailable: number;
}

export interface PracticeTypeAccuracy {
  type: ExerciseType;
  answered: number;
  correct: number;
  // 0-100; null until an exercise of this type is answered.
  accuracy: number | null;
}

export interface RankedConcept {
  conceptId: string;
  title: string;
  areaTitle: string;
  percentage: number;
  status: MasteryStatus;
}

export interface AnalyticsDashboard {
  overview: LearningAnalytics;
  xp: XPAnalytics;
  mastery: MasteryDistribution;
  areas: AreaPerformance[];
  practiceByType: PracticeTypeAccuracy[];
  mostMastered: RankedConcept[];
  leastMastered: RankedConcept[];
  insights: LearningInsights;
}
