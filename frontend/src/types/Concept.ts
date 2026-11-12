// REVIEW_NEEDED is reserved for the upcoming review scheduling: nothing sets it
// yet, but every status consumer (colors, graph, counters) already handles it.
export type ConceptStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REVIEW_NEEDED";

export interface ConceptReference {
  id: string;
  title: string;
}

export interface Concept {
  id: string;
  title: string;
  status: ConceptStatus;
  areaId: string;
  description: string;
  origin: string;
}

export interface ConceptListItem extends ConceptReference {
  status: ConceptStatus;
  description: string;
  related: ConceptReference[];
}

export interface ConceptLink extends ConceptReference {
  status: ConceptStatus;
  description: string;
  area: ConceptReference;
}

export interface ConceptInsight extends ConceptLink {
  connections: number;
  connectedAreas: ConceptReference[];
}

export interface KnowledgeInsights {
  totalConcepts: number;
  totalRelations: number;
  mostConnected: ConceptInsight[];
  recentlyAdded: ConceptInsight[];
  crossArea: ConceptInsight[];
  unconnected: ConceptInsight[];
}

export interface ConceptRelations {
  // Prerequisites: what leads to the concept, and what it opens.
  before: ConceptLink[];
  after: ConceptLink[];
  // See-also links, in either direction, with no order.
  related: ConceptLink[];
}

export interface ConceptContext {
  connections: number;
  crossAreaConnections: number;
  areaProgress: number;
  learnedConcepts: number;
  totalConcepts: number;
}

export interface LearningContext {
  concept: ConceptDetail;
  courseTitle: string;
  courseProgress: number;
  courseDescription: string;
  related: ConceptLink[];
}

export interface ConceptSequence {
  position: number;
  total: number;
  previous: ConceptReference | null;
  next: ConceptReference | null;
}

export interface ConceptDetail extends ConceptReference {
  status: ConceptStatus;
  description: string;
  origin: string;
  area: ConceptReference;
  relations: ConceptRelations;
  sequence: ConceptSequence;
  context: ConceptContext;
}
