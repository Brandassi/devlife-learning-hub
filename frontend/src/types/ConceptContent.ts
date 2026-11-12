// Educational content of one concept (see generated/conceptContent.json).
export interface ConceptContent {
  summary: string;
  topics: string[];
  objectives: string[];
  takeaways: string[];
}

export interface ContentCoverage {
  totalConcepts: number;
  withContent: number;
  // Concepts whose content is absent or incomplete, in course order.
  missing: string[];
}
