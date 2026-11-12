export type CoverageLevel = "none" | "partial" | "full";

export interface CoverageConcept {
  id: string;
  title: string;
  areaId: string;
  areaTitle: string;
  // Review questions available for the concept.
  questionCount: number;
  // Video completed, so it would enter the review cycle right away.
  learned: boolean;
}

export interface AreaCoverage {
  areaId: string;
  title: string;
  totalConcepts: number;
  // Concepts with at least one question: they can enter the review cycle.
  withExercises: number;
  // Concepts with enough questions for a complete review session.
  fullyCovered: number;
  // withExercises / totalConcepts, 0-100.
  coveragePercent: number;
  fullCoveragePercent: number;
}

export interface CoverageRecommendation {
  rank: number;
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  learned: boolean;
  connections: number;
  // Higher means more learning loop gained by writing its exercises.
  priority: number;
  reasons: string[];
}

export interface ProjectedCoverage {
  // Concepts that would receive exercises.
  added: number;
  // Questions each of them should get to be fully covered.
  questionsEach: number;
  withExercises: number;
  coveragePercent: number;
  learnedWithExercises: number;
  learnedCoveragePercent: number;
  areas: { areaId: string; title: string; coveragePercent: number }[];
}

export interface CoverageReport {
  totalConcepts: number;
  withExercises: number;
  fullyCovered: number;
  coveragePercent: number;
  fullCoveragePercent: number;
  learnedConcepts: number;
  learnedWithExercises: number;
  // Share of the concepts already learned that can be reviewed.
  learnedCoveragePercent: number;
  // Cannot enter the review cycle at all, in learning path order.
  withoutExercises: CoverageConcept[];
  // Can be reviewed, but with fewer questions than a session asks.
  partiallyCovered: CoverageConcept[];
  // Lowest coverage first.
  areas: AreaCoverage[];
  recommendations: CoverageRecommendation[];
  projected: ProjectedCoverage;
}
