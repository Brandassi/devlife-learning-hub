import type { Exercise, ExerciseResult, ExerciseType } from "./Exercise";
import type { MasteryStatus } from "./Mastery";

// Language-neutral data of Mistake Intelligence; the wording lives in
// components/mistakes/mistakeText.ts.

// How a wrong answer was wrong. Decided from the answer the learner gave.
export type MistakeKind =
  | "distractor" // multiple choice: picked a wrong alternative
  | "wrong-output" // code reading: predicted another output
  | "wrong-completion" // code completion: filled the blank with another code
  | "unmet-requirements" // code challenge: the code lacks required parts
  | "partial" // the answer contains the right one, or is part of it
  | "formatting" // right idea, wrong case, spacing or punctuation
  | "blank"; // nothing was answered

export type WeakSignal =
  | "many-attempts-low-accuracy"
  | "repeated-failure"
  | "low-mastery"
  | "low-accuracy"
  | "failed-review";

// The persisted data of one concept the analysis starts from. Every field is
// read from what the persistence layer already stores (practice, review,
// mastery, progress), so the same input can be rebuilt from MySQL.
export interface MistakeConceptInput {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  // What the concept teaches (the topics of its study content).
  topics: string[];
  exercises: { exercise: Exercise; result: ExerciseResult | null }[];
  // Finished reviews, oldest first.
  reviews: { outcome: "passed" | "failed" }[];
  reviewCount: number;
  reviewPassed: number;
  reviewFailed: number;
  mastery: number;
  masteryStatus: MasteryStatus;
  videoCompleted: boolean;
}

// One exercise whose latest attempt is wrong.
export interface Mistake {
  exerciseId: string;
  conceptId: string;
  type: ExerciseType;
  kind: MistakeKind;
  attempts: number;
  // The topic of the concept the exercise is about; null when none fits.
  topic: string | null;
  // The start of the exercise statement, for a mistake without a topic.
  prompt: string;
  // Requirements of a code challenge that were not met.
  unmet: string[];
}

export interface DifficultyItem {
  // "topic" is a topic of the concept; "exercise" is an exercise statement.
  source: "topic" | "exercise";
  text: string;
  // Wrong exercises about it.
  count: number;
}

export interface ConceptWeakness {
  conceptId: string;
  title: string;
  areaTitle: string;
  signals: WeakSignal[];
  // Higher is worse; only for ordering.
  severity: number;
  difficulties: DifficultyItem[];
  // The kind of mistake that happens most in the concept.
  dominantKind: MistakeKind | null;
  evidence: {
    attempts: number;
    answered: number;
    totalExercises: number;
    wrong: number;
    // Wrong after more than one attempt.
    persistent: number;
    // correct / answered, 0-100; null until an exercise is answered.
    accuracy: number | null;
    reviewCount: number;
    reviewFailed: number;
    mastery: number;
    masteryStatus: MasteryStatus;
  };
  recommendation: {
    // The review needs the lesson to be done; before that the lesson comes first.
    reviewTarget: "review" | "lesson";
    // The topics the review should focus on.
    focusTopics: string[];
    // Exercises to practice again.
    practiceCount: number;
  };
}

// A kind of mistake across every concept.
export interface MistakePattern {
  kind: MistakeKind;
  count: number;
  // Share of all the mistakes, 0-100.
  percent: number;
  // Concepts where it happens most.
  concepts: { conceptId: string; title: string; count: number }[];
}

// A topic that keeps being missed.
export interface MissedTopic {
  topic: string;
  conceptId: string;
  conceptTitle: string;
  count: number;
}

// A concept a detection picked, with the numbers it was picked by.
export interface DetectedConcept {
  conceptId: string;
  title: string;
  areaTitle: string;
  attempts: number;
  answered: number;
  accuracy: number | null;
  mastery: number;
  reviewFailed: number;
  persistent: number;
}

export interface MistakeIntelligence {
  hasEvidence: boolean;
  totalMistakes: number;
  weakConcepts: ConceptWeakness[];
  commonMistakes: MistakePattern[];
  missedTopics: MissedTopic[];
  // The detections, each ordered from the worst concept down.
  manyAttemptsLowAccuracy: DetectedConcept[];
  repeatedlyFailed: DetectedConcept[];
  lowMastery: DetectedConcept[];
}
