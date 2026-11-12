import type { ReviewPriority } from "./Review";

// Language-neutral data for the coach's advice; the wording lives in
// components/coach/advisor/advisorText.ts.

export interface ConceptRef {
  id: string;
  title: string;
}

export interface AreaRef {
  id: string;
  title: string;
}

// Why now: where the recommendation sits in the learner's path.
export type Continuity =
  // Nothing was completed yet.
  | { kind: "start" }
  // A prerequisite of the concept is the latest one completed.
  | { kind: "follows"; from: ConceptRef }
  // Same area as the latest completed concept.
  | { kind: "same-area"; area: AreaRef; from: ConceptRef }
  // The path moves to another area.
  | { kind: "new-area"; from: AreaRef; to: AreaRef }
  // The concept is already learned: the path resumes after the review.
  | { kind: "revisit"; resume: ConceptRef | null };

export interface PrerequisiteStatus {
  total: number;
  completed: number;
  done: ConceptRef[];
  pending: ConceptRef[];
}

export interface ReviewSituation {
  // The recommended concept's own review, when it has one to show.
  concept: {
    score: number;
    priority: ReviewPriority;
    needsReview: boolean;
  } | null;
  // Concepts waiting for review, and how many of them are urgent.
  queueSize: number;
  urgent: number;
}

export interface WhyInsight {
  prerequisites: PrerequisiteStatus;
  continuity: Continuity;
  // Concepts that depend on the recommended one, and how many of them have
  // every other prerequisite done (so they open as soon as it is completed).
  dependents: { total: number; unlockable: number };
  review: ReviewSituation;
}

export interface CompletionStep {
  before: number;
  after: number;
}

// What the recommendation changes once it is done.
export type ImpactInsight =
  | {
      kind: "completion";
      unlocked: number;
      area: AreaRef & {
        learned: CompletionStep;
        total: number;
        percent: CompletionStep;
      };
      course: {
        learned: CompletionStep;
        total: number;
        percent: CompletionStep;
      };
      // What stays blocked while it is not done.
      ignored: { blocked: ConceptRef[] };
    }
  | {
      kind: "review";
      queue: CompletionStep;
      score: number;
      priority: ReviewPriority | null;
    }
  | {
      kind: "reinforcement";
      mastery: number;
      target: number;
    };

export interface NextConcept {
  conceptId: string;
  title: string;
  areaTitle: string;
  // Opens when the recommendation is completed, or follows on the path.
  relation: "unlocked" | "path";
  // Prerequisites still pending once the recommendation is done.
  pendingPrerequisites: number;
}

export type ReviewPressure = "low" | "moderate" | "high";

export interface RiskConcept {
  conceptId: string;
  title: string;
  // Whole days until the review engine foresees it as due.
  dueInDays: number;
}

export interface ReviewRisk {
  // No overdue review and none coming up.
  clear: boolean;
  overdue: number;
  urgent: number;
  // Learned concepts that become due within the horizon.
  atRiskCount: number;
  atRisk: RiskConcept[];
  horizonDays: number;
  learned: number;
  // Share of the learned concepts that are overdue, 0-100.
  pressurePercent: number;
  pressure: ReviewPressure;
}

export interface CoachInsights {
  // The recommendation the insights are about; null when nothing is pending.
  conceptId: string | null;
  why: WhyInsight | null;
  impact: ImpactInsight | null;
  next: NextConcept[];
  risk: ReviewRisk;
}
