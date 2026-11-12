import type { ConceptStatus } from "./Concept";

// Language-neutral readiness data; the wording lives in
// components/readiness/readinessText.ts.

// Whether a concept can be studied now, by how many of its prerequisites the
// learner already completed:
//   READY        all of them (or it has none)
//   IN_PROGRESS  at least one, but not all
//   BLOCKED      none
export type ReadinessLevel = "READY" | "IN_PROGRESS" | "BLOCKED";

export interface ReadinessPrerequisite {
  id: string;
  title: string;
  areaId: string;
  areaTitle: string;
  status: ConceptStatus;
  // Learned: the video is completed (a pending review does not undo it).
  completed: boolean;
}

export interface ReadinessAssessment {
  level: ReadinessLevel;
  // 0-100: the share of the prerequisites completed; 100 without any.
  score: number;
  completed: number;
  total: number;
}

export interface ConceptReadiness extends ReadinessAssessment {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  status: ConceptStatus;
  // The concept itself is already learned: its readiness only informs.
  learned: boolean;
  // In learning-path order.
  prerequisites: ReadinessPrerequisite[];
}

// What is left to study, by how close it is to being studied.
export interface ReadinessBoard {
  // Every prerequisite completed: a lesson already started comes first.
  readyNext: ConceptReadiness[];
  // Some prerequisites completed: the closest ones first.
  availableSoon: ConceptReadiness[];
  // No prerequisite completed.
  blocked: ConceptReadiness[];
}
