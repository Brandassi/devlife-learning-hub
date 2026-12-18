import conceptsJson from "../generated/concepts.json";
import coursesJson from "../generated/courses.json";
import graphJson from "../generated/graph.json";
import knowledgeAreasJson from "../generated/knowledgeAreas.json";
import type { Concept, ConceptStatus } from "../types/Concept";
import type { Course } from "../types/Course";
import type { GraphEdge, GraphEdgeType } from "../types/Graph";
import type { KnowledgeArea } from "../types/KnowledgeArea";
import { DEFAULT_COURSE_ID, GENERATED_JAVA_COURSE_ID } from "./courseIdentity";

// Contracts of the files produced by the Java export pipeline (src/generated).
// This module is the only place that reads them: it turns the generated records
// into the shapes the UI already consumes, so everything else stays untouched.

interface GeneratedCourse {
  id: string;
  title: string;
  progress: number;
  currentConceptId: string | null;
  nextConceptId: string | null;
}

interface GeneratedKnowledgeArea {
  id: string;
  title: string;
  progress: number;
  learnedConcepts: number;
  totalConcepts: number;
  conceptIds: string[];
}

interface GeneratedConcept {
  id: string;
  title: string;
  description: string;
  status: string | null;
  areaId: string;
  origin: string;
  prerequisiteIds: string[];
  relatedIds: string[];
}

interface GeneratedGraph {
  nodes: { id: string; label: string; areaId: string }[];
  edges: { source: string; target: string; type: string }[];
}

const generatedCourses: GeneratedCourse[] = coursesJson;
const generatedAreas: GeneratedKnowledgeArea[] = knowledgeAreasJson;
const generatedConcepts: GeneratedConcept[] = conceptsJson;
const generatedGraph: GeneratedGraph = graphJson;

// The generated export still uses the original Portuguese study statuses.
const GENERATED_STATUSES: Record<string, ConceptStatus> = {
  estudado: "COMPLETED",
  estudando: "IN_PROGRESS",
  proximo: "NOT_STARTED",
};

// The export carries no study progress yet, so a missing status means "not started".
function toStatus(value: string | null): ConceptStatus {
  return (value && GENERATED_STATUSES[value]) || "NOT_STARTED";
}

// Kept in file order: the position inside an area defines the learning path.
export const concepts: Concept[] = generatedConcepts.map(
  ({ id, title, status, areaId, description, origin }) => ({
    id,
    title,
    status: toStatus(status),
    areaId,
    description,
    origin,
  }),
);

export const knowledgeAreas: KnowledgeArea[] = generatedAreas.map(
  ({ id, title, progress, learnedConcepts, totalConcepts }) => ({
    id,
    title,
    progress,
    learnedConcepts,
    totalConcepts,
  }),
);

function toEdgeType(value: string): GraphEdgeType {
  if (value === "prerequisite" || value === "related") {
    return value;
  }

  throw new Error(`Invalid edge type "${value}" in generated/graph.json.`);
}

// Every relation of the graph, typed.
export const graphEdges: GraphEdge[] = generatedGraph.edges.map(
  ({ source, target, type }) => ({ source, target, type: toEdgeType(type) }),
);

// Only the relations that set an order. What decides whether a concept can be
// studied (readiness, the coach, the path) reads these; the see-also links
// (type "related") are for exploring.
export const prerequisiteEdges: GraphEdge[] = graphEdges.filter(
  (edge) => edge.type === "prerequisite",
);

const conceptById = new Map<string, Concept>(concepts.map((c) => [c.id, c]));
const areaTitleById = new Map<string, string>(
  knowledgeAreas.map((a) => [a.id, a.title]),
);

// The generated course only references concepts by id; the title, area and
// description the UI shows are resolved from the generated concepts.
export const courses: Course[] = generatedCourses.map((course) => {
  const current = conceptById.get(course.currentConceptId ?? "") ?? concepts[0];
  const next = conceptById.get(course.nextConceptId ?? "");

  return {
    id: course.id === GENERATED_JAVA_COURSE_ID ? DEFAULT_COURSE_ID : course.id,
    slug: course.id === GENERATED_JAVA_COURSE_ID ? DEFAULT_COURSE_ID : course.id,
    title: course.title,
    category: "Backend",
    modulesCount: knowledgeAreas.length,
    lessonsCount: concepts.length,
    isDefault: true,
    status: "PUBLISHED",
    learningPathStatus: "AVAILABLE",
    progress: course.progress,
    nextConcept: next?.title ?? "",
    area: current ? (areaTitleById.get(current.areaId) ?? current.areaId) : "",
    description: current?.description ?? "",
  };
});
