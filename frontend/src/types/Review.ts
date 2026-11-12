import type { ConceptStatus } from "./Concept";
import type { Exercise } from "./Exercise";

type ReviewOutcome = "passed" | "failed";

// Why a concept needs review. Any of them is enough.
export type ReviewReason =
  | "low-score"
  | "accuracy-drop"
  | "forgotten"
  | "failed-review";

export type ReviewPriority = "urgent" | "high" | "medium" | "low";

// One finished review of a concept.
export interface ReviewHistoryEntry {
  at: string;
  outcome: ReviewOutcome;
  correct: number;
  total: number;
  scoreBefore: number;
  scoreAfter: number;
}

// What is persisted per concept.
export interface ReviewRecord {
  lastReviewedAt: string | null;
  lastInteractionAt: string | null;
  reviewCount: number;
  successfulReviews: number;
  failedReviews: number;
  // Score at the last time the record changed. The live score decays with
  // time, so screens use getConceptReview().score instead.
  reviewScore: number;
  history: ReviewHistoryEntry[];
}

// Everything the scoring model looks at, already reduced to plain numbers.
export interface ReviewSignals {
  videoCompleted: boolean;
  watchedPercent: number;
  // Whether review questions exist for the concept.
  reviewable: boolean;
  totalExercises: number;
  completedExercises: number;
  // 0-100, over the exercises answered.
  accuracy: number;
  successfulReviews: number;
  failedReviews: number;
  // null when it never happened.
  daysSinceInteraction: number | null;
  daysSinceReview: number | null;
  lastReviewFailed: boolean;
}

export interface ReviewScoreBreakdown {
  video: number;
  practice: number;
  recency: number;
  reviews: number;
  // 0-100.
  total: number;
  // Estimated chance of still remembering the concept, 0-1.
  retention: number;
  // How many days the memory lasts; grows with accuracy and good reviews.
  stabilityDays: number;
}

export interface ReviewEvaluation {
  score: number;
  breakdown: ReviewScoreBreakdown;
  // Learned and practiced, so it takes part in the review cycle.
  tracking: boolean;
  needsReview: boolean;
  reasons: ReviewReason[];
  priority: ReviewPriority;
}

export interface ConceptReview extends ReviewEvaluation {
  conceptId: string;
  status: ConceptStatus;
  reviewable: boolean;
  videoCompleted: boolean;
  reviewCount: number;
  successfulReviews: number;
  failedReviews: number;
  lastReviewedAt: string | null;
  lastInteractionAt: string | null;
  // ISO date; null when no review is foreseen.
  nextSuggestedReviewAt: string | null;
  history: ReviewHistoryEntry[];
}

export interface ReviewQueueItem {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  priority: ReviewPriority;
  score: number;
  lastReviewedAt: string | null;
  reasons: ReviewReason[];
}

export interface ConceptScoreRef {
  id: string;
  title: string;
  score: number;
}

export interface AreaReview {
  needingReview: ConceptScoreRef[];
  // null when no concept of the area was learned yet.
  averageScore: number | null;
  strongest: ConceptScoreRef[];
  weakest: ConceptScoreRef[];
}

export interface ReviewSessionItem {
  conceptId: string;
  title: string;
  // Score when the session was planned, to show the change afterwards.
  scoreBefore: number;
  questions: readonly Exercise[];
}

export interface ReviewSessionResult {
  conceptId: string;
  outcome: ReviewOutcome;
  correct: number;
  total: number;
  scoreBefore: number;
  scoreAfter: number;
}

export interface LearningAnalytics {
  timeStudiedSeconds: number;
  videosCompleted: number;
  totalVideos: number;
  totalConcepts: number;
  averageMastery: number;
  masteredConcepts: number;
  totalXP: number;
  currentLevel: number;
  xpToNextLevel: number;
  // 0-100; null until an exercise is answered.
  exerciseAccuracy: number | null;
  exercisesAnswered: number;
  reviewsCompleted: number;
  // 0-100; null until a review is completed.
  reviewSuccessRate: number | null;
  // Average estimated retention of the learned concepts, 0-100.
  conceptRetention: number | null;
}
