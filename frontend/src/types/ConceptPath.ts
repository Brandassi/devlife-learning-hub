import type { JourneyState } from "./Journey";

// Language-neutral data for the concept page's path; the wording lives in
// components/knowledge/ConceptPathSection.tsx.

export interface PathConcept {
  id: string;
  title: string;
  areaId: string;
  areaTitle: string;
  // The journey's four states, so the path reads like the roadmap.
  state: JourneyState;
  // Learned, but the review engine asks for another review.
  reviewDue: boolean;
  // Belongs to an area other than the current concept's.
  crossArea: boolean;
  // The concept the learning coach recommends right now.
  recommended: boolean;
}

export interface ConceptPathInsights {
  prerequisites: number;
  // Prerequisites already learned.
  prerequisitesDone: number;
  dependents: number;
  // Concepts linked only as see-also (type "related"), not as prerequisites.
  related: number;
  // Other areas those related concepts belong to.
  relatedAreas: number;
}

export interface ConceptPath {
  current: PathConcept;
  prerequisites: PathConcept[];
  unlocked: PathConcept[];
  insights: ConceptPathInsights;
}
