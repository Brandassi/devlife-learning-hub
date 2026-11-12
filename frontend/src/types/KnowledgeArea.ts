import type { ConceptListItem } from "./Concept";
import type { AreaReview } from "./Review";

export interface KnowledgeArea {
  id: string;
  title: string;
  progress: number;
  learnedConcepts: number;
  totalConcepts: number;
}

export interface KnowledgeAreaDetail extends KnowledgeArea {
  concepts: ConceptListItem[];
  review: AreaReview;
}
