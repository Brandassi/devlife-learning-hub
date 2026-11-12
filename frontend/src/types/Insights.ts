import type { ConceptStatus } from "./Concept";
import type { MasteryStatus } from "./Mastery";
import type { ReviewPriority, ReviewReason } from "./Review";

// Everything here is language-neutral data; the wording lives in
// utils/insightFormat.ts.

export interface ConceptInsight {
  conceptId: string;
  areaId: string;
  title: string;
  areaTitle: string;
  // Mastery, 0-100.
  percentage: number;
  status: MasteryStatus;
  xpEarned: number;
  xpAvailable: number;
  practiceCorrect: number;
  practiceTotal: number;
  // Review score, 0-100; null until the concept is tracked by the review engine.
  reviewScore: number | null;
}

export interface AreaInsight {
  areaId: string;
  title: string;
  // Average mastery of every concept of the area, 0-100.
  averageMastery: number;
  masteredConcepts: number;
  totalConcepts: number;
  startedConcepts: number;
  practiceAccuracy: number | null;
  xpEarned: number;
  xpAvailable: number;
}

export interface NextConceptRecommendation {
  conceptId: string;
  title: string;
  areaTitle: string;
  // "continue": the lesson was started; "start": the next one of the path.
  kind: "continue" | "start";
  status: ConceptStatus;
  watchedPercent: number;
}

export interface ReviewTargetRecommendation {
  conceptId: string;
  title: string;
  areaTitle: string;
  // "due": the review engine asks for it; "reinforce": the weakest started concept.
  kind: "due" | "reinforce";
  priority: ReviewPriority | null;
  reasons: ReviewReason[];
  // Review score for a due concept, mastery for a reinforcement; 0-100.
  score: number;
  // Concepts waiting in the review queue.
  queueSize: number;
}

export type VelocityTrend = "up" | "steady" | "down" | "none";

export interface LearningVelocity {
  // Days observed: from the first activity of the window, between 7 and 14.
  observedDays: number;
  xpPerWeek: number;
  exercisesPerWeek: number;
  // Days with XP or exercises in the 14-day window.
  activeDays: number;
  xpLast7Days: number;
  xpPrevious7Days: number;
  trend: VelocityTrend;
}

export type ForecastStatus =
  // Every exercise of the course is already done.
  | "complete"
  // A date can be estimated from the current pace.
  | "projected"
  // The pace is too slow for a date within the forecast horizon.
  | "far"
  // No recent XP: there is no pace to project.
  | "unknown";

export type ForecastConfidence = "low" | "medium" | "high";

export interface CompletionForecast {
  status: ForecastStatus;
  confidence: ForecastConfidence;
  totalXP: number;
  maxXP: number;
  remainingXP: number;
  // Share of the exercise bank earned, 0-100.
  completionPercent: number;
  xpPerDay: number;
  daysRemaining: number | null;
  // Local day, "YYYY-MM-DD".
  estimatedDate: string | null;
}

export interface LearningInsights {
  strongestConcept: ConceptInsight | null;
  weakestConcept: ConceptInsight | null;
  strongestArea: AreaInsight | null;
  weakestArea: AreaInsight | null;
  nextConcept: NextConceptRecommendation | null;
  reviewTarget: ReviewTargetRecommendation | null;
  velocity: LearningVelocity;
  forecast: CompletionForecast;
}
