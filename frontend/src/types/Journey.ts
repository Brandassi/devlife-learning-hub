import type { ConceptStatus } from "./Concept";
import type { CoachFact, RouteStep } from "./Coach";
import type { ReadinessBoard } from "./Readiness";

// Language-neutral journey data; the wording lives in components/journey/journeyText.ts.

// What the learner sees for a concept. "mastered" is a learned concept the
// mastery model also rates as mastered.
export type JourneyState =
  | "not-started"
  | "in-progress"
  | "completed"
  | "mastered";

export interface JourneyConcept {
  id: string;
  title: string;
  state: JourneyState;
  // Learned, but the review engine asks for another review.
  reviewDue: boolean;
}

export interface JourneyCounts {
  // Learned concepts, mastered ones included: the number the progress shows.
  completed: number;
  inProgress: number;
  // A subset of the completed ones.
  mastered: number;
  // Not started.
  remaining: number;
}

export interface JourneyArea {
  id: string;
  title: string;
  concepts: JourneyConcept[];
  counts: JourneyCounts;
  // 0-100, the area progress of the knowledge service.
  percent: number;
  // The concept the coach points the learner at belongs to this area.
  hasFocus: boolean;
}

export interface JourneyFocus {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  status: ConceptStatus;
  // Share of the lesson video watched, 0-100.
  watchedPercent: number;
  // Mastery model percentage, 0-100.
  mastery: number;
}

export interface JourneyNext {
  step: RouteStep;
  // Why it comes next, from the coach's explanation.
  facts: CoachFact[];
}

export interface Journey {
  total: number;
  completed: number;
  // 0-100, as the course progress of the sidebar.
  percent: number;
  counts: JourneyCounts;
  focus: JourneyFocus | null;
  next: JourneyNext | null;
  // What is left to study, by readiness (see services/readinessService.ts).
  readiness: ReadinessBoard;
  areas: JourneyArea[];
}
