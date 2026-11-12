export type MasteryStatus = "NOT_STARTED" | "IN_PROGRESS" | "MASTERED";

export interface ConceptMastery {
  conceptId: string;
  percentage: number;
  status: MasteryStatus;
  videoCompleted: boolean;
  practiceCorrect: number;
  practiceTotal: number;
  reviewPassed: number;
  reviewTotal: number;
  xpEarned: number;
  xpAvailable: number;
}

// What still separates a concept from mastery, in the units of the mastery model.
export interface MasteryGap {
  conceptId: string;
  percentage: number;
  // The percentage that counts as mastered.
  target: number;
  status: MasteryStatus;
  videoCompleted: boolean;
  // Mastery points each component can still add (video, practice, review).
  videoPoints: number;
  practicePoints: number;
  reviewPoints: number;
  // Exercises never answered, and answered ones whose latest attempt is wrong.
  unanswered: number;
  incorrect: number;
}

export interface MasterySummary {
  totalConcepts: number;
  masteredConcepts: number;
  averageMastery: number;
}
