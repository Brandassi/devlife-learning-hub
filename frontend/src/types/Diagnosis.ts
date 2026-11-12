import type { MasteryStatus } from "./Mastery";
import type { ReviewPriority, ReviewReason } from "./Review";

// Language-neutral data of the learning diagnosis; the wording lives in
// components/diagnosis/diagnosisText.ts.

// Everything the diagnosis knows about one concept, already reduced to numbers.
export interface ConceptEvidence {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  videoCompleted: boolean;
  totalExercises: number;
  // Exercises answered at least once.
  answered: number;
  // Answered exercises whose latest attempt is right, and wrong.
  correct: number;
  wrong: number;
  // Attempts over every exercise of the concept.
  attempts: number;
  // Exercises tried more than once that are still wrong.
  persistent: number;
  // correct / answered, 0-100; null until an exercise is answered.
  accuracy: number | null;
  reviewCount: number;
  reviewPassed: number;
  reviewFailed: number;
  lastReviewFailed: boolean;
  needsReview: boolean;
  reviewPriority: ReviewPriority | null;
  // The review engine's score, 0-100.
  reviewScore: number;
  reviewReasons: ReviewReason[];
  // Mastery model, 0-100.
  mastery: number;
  masteryStatus: MasteryStatus;
}

export interface AreaDiagnosis {
  areaId: string;
  title: string;
  totalConcepts: number;
  // Concepts whose lesson was completed.
  learnedConcepts: number;
  answered: number;
  wrong: number;
  attempts: number;
  // 0-100; null without an answered exercise / a finished review.
  practiceAccuracy: number | null;
  reviewAccuracy: number | null;
  reviewCount: number;
  failedReviews: number;
  // Practice and review combined, 0-100; null without evidence.
  score: number | null;
  // Enough answers or reviews to judge the area.
  enoughEvidence: boolean;
  // Learned concepts the review engine asks to review, the urgent ones among
  // them, and the average review score of the learned concepts.
  needingReview: number;
  urgentReviews: number;
  averageReviewScore: number | null;
  // Wrong answers plus failed reviews, and their share of everything tried.
  failures: number;
  failureRate: number | null;
}

export interface MissedConcept {
  conceptId: string;
  title: string;
  areaTitle: string;
  wrong: number;
  answered: number;
  totalExercises: number;
  attempts: number;
  accuracy: number | null;
  failedReviews: number;
}

// A concept tried many times and still mostly wrong.
export interface RiskConcept {
  conceptId: string;
  title: string;
  areaTitle: string;
  attempts: number;
  answered: number;
  accuracy: number;
  persistent: number;
  level: "high" | "medium";
}

// Why a recommendation is made: a fact the learner can check, with the numbers.
export type EvidenceCode =
  | "high-attempts-low-accuracy"
  | "persistent-wrong"
  | "wrong-exercises"
  | "failed-review"
  | "review-due"
  | "low-review-score"
  | "weak-area"
  | "no-practice"
  | "lesson-completed";

export interface Evidence {
  code: EvidenceCode;
  // The numbers the fact is about (see diagnosisText.ts).
  a?: number;
  b?: number;
  // Text, for a fact about a name (the area, the priority).
  text?: string;
}

// What to do: study the concept again, do the review, or practice.
export type RecommendationKind = "concept" | "review" | "exercises";

export interface Recommendation {
  id: string;
  kind: RecommendationKind;
  conceptId: string;
  title: string;
  areaTitle: string;
  // How many exercises the action is about (kind "exercises").
  count: number;
  evidence: Evidence[];
}

export interface LearningDiagnosis {
  // Any exercise answered or review finished at all.
  hasEvidence: boolean;
  answeredExercises: number;
  finishedReviews: number;
  // Areas well above / below the line, best / worst first.
  strongAreas: AreaDiagnosis[];
  weakAreas: AreaDiagnosis[];
  // Areas without enough answers to be judged.
  unjudgedAreas: number;
  failedAreas: AreaDiagnosis[];
  reviewRiskAreas: AreaDiagnosis[];
  missedConcepts: MissedConcept[];
  riskConcepts: RiskConcept[];
  recommendations: Recommendation[];
}
