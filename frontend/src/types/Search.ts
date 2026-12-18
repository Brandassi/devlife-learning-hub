import type { ConceptReference, ConceptStatus } from "./Concept";

// One result category per searchable dataset.
export type SearchResultType =
  | "concept"
  | "area"
  | "note"
  | "content"
  | "reference"
  | "resource";

// The blocks of the concept page a result can open.
export type ConceptSection = "study-guide" | "practice" | "notes" | "resources";

// Where the action of a result leads.
export type SearchTarget =
  | { kind: "area"; areaId: string }
  | { kind: "concept"; conceptId: string; section?: ConceptSection }
  | { kind: "external"; url: string };

// A piece of an excerpt: the matched words are marked.
export interface ExcerptPart {
  text: string;
  match: boolean;
}

export interface SearchResult {
  key: string;
  type: SearchResultType;
  title: string;
  // Where the item comes from: the documentation, the platform, the section.
  source?: string;
  // The concept the result belongs to; absent for concepts and areas.
  concept?: ConceptReference;
  // Other concepts that share the same reference or resource.
  otherConcepts: number;
  excerpt?: ExcerptPart[];
  target: SearchTarget;
  // Concepts only.
  status?: ConceptStatus;
  area?: string;
  related?: ConceptReference[];
}

export interface SearchGroup {
  type: SearchResultType;
  results: SearchResult[];
}

export interface SearchResponse {
  courseId: string;
  total: number;
  // In display order; a category without results is left out.
  groups: SearchGroup[];
}
