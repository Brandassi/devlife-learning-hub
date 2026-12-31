import {
  concepts as generatedConcepts,
  courses as generatedCourses,
  graphEdges,
  knowledgeAreas as generatedAreas,
  prerequisiteEdges,
} from "./generatedData";
import {
  calculatePercentage,
  getCompletedLessonIdsForCourse,
  getConceptStatus,
  getProgressSnapshot,
} from "./progressService";
import type {
  Concept,
  ConceptContext,
  ConceptDetail,
  ConceptInsight,
  ConceptLink,
  ConceptListItem,
  ConceptReference,
  ConceptRelations,
  KnowledgeInsights,
} from "../types/Concept";
import type { Course } from "../types/Course";
import type { GraphData, GraphStructure } from "../types/Graph";
import type {
  KnowledgeArea,
  KnowledgeAreaDetail,
} from "../types/KnowledgeArea";
import { isLearned } from "../utils/status";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import {
  getActiveCourseId,
  getActiveCourseRevision,
  getCourseById,
  isLearningPathAvailable,
} from "./courseService";

// Single data-access boundary for the UI: pages and components never read the
// generated JSON directly. Each function maps to a REST endpoint (see comments);
// swapping the generated files for fetch calls here requires no change anywhere
// else in the frontend.

const RECENT_CONCEPTS_LIMIT = 5;

// The generated files are only the structure and the baseline. Status, current
// concept and every percentage are derived from the local progress (see
// progressService) and rebuilt once per progress change.
interface KnowledgeState {
  courseId: string;
  revision: number;
  courseRevision: number;
  concepts: Concept[];
  conceptById: Map<string, Concept>;
  knowledgeAreas: KnowledgeArea[];
  areaById: Map<string, KnowledgeArea>;
  courses: Course[];
  currentConcept: Concept;
}

let cachedState: KnowledgeState | null = null;

function buildState(courseId: string): KnowledgeState {
  const course = getCourseById(courseId);
  if (!isLearningPathAvailable(course)) {
    throw new Error(`The learning path for course "${courseId}" is not available.`);
  }

  const progress = getProgressSnapshot();
  const hasExplicitStructure = Array.isArray(course.lessons);
  if (courseId !== DEFAULT_COURSE_ID || hasExplicitStructure) {
    const modules = [...(course.modules ?? [])].sort((a, b) => a.order - b.order);
    const lessons = [...(course.lessons ?? [])].sort((a, b) => a.order - b.order);
    const completedForCourse =
      progress.courseId === courseId
        ? progress.completedIds
        : getCompletedLessonIdsForCourse(
            courseId,
            lessons.map((item) => item.id),
          );
    const moduleById = new Map(modules.map((module) => [module.id, module]));
    const customConcepts = lessons.map<Concept>((lesson) => {
      const module = lesson.moduleId ? moduleById.get(lesson.moduleId) : undefined;
      const status =
        progress.courseId === courseId
          ? getConceptStatus(lesson.id, progress)
          : completedForCourse.has(lesson.id)
            ? "COMPLETED"
            : "NOT_STARTED";
      return {
        id: lesson.id,
        title: lesson.title,
        status,
        areaId: module?.id ?? modules[0]?.id ?? `${courseId}--module--default`,
        description: lesson.description ?? "",
        origin: lesson.source === "youtube-playlist" ? "Playlist do YouTube" : "Curso customizado",
      };
    });
    const customAreas: KnowledgeArea[] = modules.map((module) => {
      const moduleLessons = customConcepts.filter((concept) => concept.areaId === module.id);
      const learned = moduleLessons.filter((concept) => isLearned(concept.status)).length;
      return {
        id: module.id,
        title: module.title,
        totalConcepts: moduleLessons.length,
        learnedConcepts: learned,
        progress: calculatePercentage(learned, moduleLessons.length),
      };
    });
    const conceptById = new Map(customConcepts.map((concept) => [concept.id, concept]));
    const areaById = new Map(customAreas.map((area) => [area.id, area]));
    const firstPending = customConcepts.find((concept) => !isLearned(concept.status));
    const currentConcept =
      (progress.courseId === courseId ? conceptById.get(progress.currentConceptId ?? "") : undefined) ??
      firstPending ??
      customConcepts[0];
    if (!currentConcept) {
      throw new Error(`O curso "${course.title}" ainda não possui aulas publicadas.`);
    }

    return {
      courseId,
      revision: getStateRevision(progress.revision),
      courseRevision: getActiveCourseRevision(),
      concepts: customConcepts,
      conceptById,
      knowledgeAreas: customAreas,
      areaById,
      courses: [{ ...course, progress: calculatePercentage(completedForCourse.size, lessons.length) }],
      currentConcept,
    };
  }

  const completedJavaIds =
    progress.courseId === DEFAULT_COURSE_ID
      ? progress.completedIds
      : getCompletedLessonIdsForCourse(DEFAULT_COURSE_ID);
  const concepts = generatedConcepts.map<Concept>((concept) => ({
    ...concept,
    status:
      progress.courseId === DEFAULT_COURSE_ID
        ? getConceptStatus(concept.id, progress)
        : completedJavaIds.has(concept.id)
          ? "COMPLETED"
          : "NOT_STARTED",
  }));
  const conceptById = new Map(concepts.map((c) => [c.id, c]));

  const knowledgeAreas = generatedAreas.map<KnowledgeArea>((area) => {
    const learnedConcepts = concepts.filter(
      (c) => c.areaId === area.id && isLearned(c.status),
    ).length;

    return {
      ...area,
      learnedConcepts,
      progress: calculatePercentage(learnedConcepts, area.totalConcepts),
    };
  });
  const areaById = new Map(knowledgeAreas.map((a) => [a.id, a]));

  const currentConcept =
    (progress.courseId === DEFAULT_COURSE_ID
      ? conceptById.get(progress.currentConceptId ?? "")
      : concepts.find((c) => !isLearned(c.status))) ??
    concepts[concepts.length - 1];
  const nextConcept =
    progress.courseId === DEFAULT_COURSE_ID
      ? conceptById.get(progress.nextConceptId ?? "")
      : undefined;

  // The generated course spans every concept of the path.
  const courseProgress = calculatePercentage(
    completedJavaIds.size,
    concepts.length,
  );
  const courses = generatedCourses.map<Course>((course) => ({
    ...course,
    progress: courseProgress,
    nextConcept: nextConcept?.title ?? "",
    area: currentConcept
      ? (areaById.get(currentConcept.areaId)?.title ?? currentConcept.areaId)
      : course.area,
    description: currentConcept?.description ?? course.description,
  }));

  return {
    courseId,
    revision: getStateRevision(progress.revision),
    courseRevision: getActiveCourseRevision(),
    concepts,
    conceptById,
    knowledgeAreas,
    areaById,
    courses,
    currentConcept,
  };
}

// The state depends on the progress revision.
function getStateRevision(progressRevision: number): number {
  return progressRevision;
}

function getState(courseId = getActiveCourseId()): KnowledgeState {
  if (
    cachedState?.courseId !== courseId ||
    cachedState?.revision !== getStateRevision(getProgressSnapshot().revision) ||
    cachedState?.courseRevision !== getActiveCourseRevision()
  ) {
    cachedState = buildState(courseId);
  }

  return cachedState;
}

// Synchronous snapshot shared with the search index.
export function getKnowledgeSnapshot(courseId = getActiveCourseId()): {
  courseId: string;
  revision: number;
  concepts: Concept[];
  knowledgeAreas: KnowledgeArea[];
} {
  const { courseId: activeCourseId, revision, concepts, knowledgeAreas } = getState(courseId);

  return { courseId: activeCourseId, revision, concepts, knowledgeAreas };
}

function toReference({ id, title }: Concept): ConceptReference {
  return { id, title };
}

function toLink(concept: Concept): ConceptLink {
  const { areaById } = getState();

  return {
    id: concept.id,
    title: concept.title,
    status: concept.status,
    description: concept.description,
    area: {
      id: concept.areaId,
      title: areaById.get(concept.areaId)?.title ?? concept.areaId,
    },
  };
}

function toLinks(ids: string[]): ConceptLink[] {
  const { conceptById } = getState();

  return ids.flatMap((id) => {
    const concept = conceptById.get(id);
    return concept ? [toLink(concept)] : [];
  });
}

// Prerequisites go in "before" (what leads to the concept) and "after" (what it
// opens); the see-also links of either direction go in "related".
function getRelations(conceptId: string): ConceptRelations {
  return {
    before: toLinks(
      prerequisiteEdges
        .filter((e) => e.target === conceptId)
        .map((e) => e.source),
    ),
    after: toLinks(
      prerequisiteEdges
        .filter((e) => e.source === conceptId)
        .map((e) => e.target),
    ),
    related: toLinks(
      graphEdges
        .filter(
          (e) =>
            e.type === "related" &&
            (e.source === conceptId || e.target === conceptId),
        )
        .map((e) => (e.source === conceptId ? e.target : e.source)),
    ),
  };
}

// Synchronous lookup shared with the search index: every concept linked to this
// one, whatever the type of the relation.
export function getRelatedConcepts(conceptId: string): ConceptLink[] {
  const { before, after, related } = getRelations(conceptId);

  return [...before, ...after, ...related];
}

function getConnectedAreas(concept: Concept): ConceptReference[] {
  const areas = new Map<string, ConceptReference>();

  getRelatedConcepts(concept.id).forEach(({ area }) => {
    if (area.id !== concept.areaId) {
      areas.set(area.id, area);
    }
  });

  return [...areas.values()];
}

function toInsight(concept: Concept): ConceptInsight {
  return {
    ...toLink(concept),
    connections: getRelatedConcepts(concept.id).length,
    connectedAreas: getConnectedAreas(concept),
  };
}

function buildConceptDetail(concept: Concept): ConceptDetail {
  const { areaById, concepts } = getState();
  const area = areaById.get(concept.areaId);
  const siblings = concepts.filter((c) => c.areaId === concept.areaId);
  const index = siblings.findIndex((c) => c.id === concept.id);
  const relations = getRelations(concept.id);
  const context: ConceptContext = {
    connections:
      relations.before.length + relations.after.length + relations.related.length,
    crossAreaConnections: getConnectedAreas(concept).length,
    areaProgress: area?.progress ?? 0,
    learnedConcepts: area?.learnedConcepts ?? 0,
    totalConcepts: area?.totalConcepts ?? siblings.length,
  };

  return {
    id: concept.id,
    title: concept.title,
    status: concept.status,
    description: concept.description,
    origin: concept.origin,
    area: { id: concept.areaId, title: area?.title ?? concept.areaId },
    relations,
    sequence: {
      position: index + 1,
      total: siblings.length,
      previous: index > 0 ? toReference(siblings[index - 1]) : null,
      next:
        index < siblings.length - 1 ? toReference(siblings[index + 1]) : null,
    },
    context,
  };
}

// GET /api/knowledge-areas
export async function getKnowledgeAreas(courseId = getActiveCourseId()): Promise<KnowledgeArea[]> {
  return getState(courseId).knowledgeAreas;
}

// GET /api/knowledge-areas/{id}
export async function getKnowledgeAreaDetail(
  id: string,
  courseId = getActiveCourseId(),
): Promise<KnowledgeAreaDetail | null> {
  const { areaById, concepts } = getState(courseId);
  const area = areaById.get(id);

  if (!area) {
    return null;
  }

  return {
    ...area,
    concepts: concepts
      .filter((c) => c.areaId === id)
      .map<ConceptListItem>((c) => {
        const { before, after, related } = getRelations(c.id);

        return {
          id: c.id,
          title: c.title,
          status: c.status,
          description: c.description,
          related: [...before, ...after, ...related],
        };
      }),
  };
}

// GET /api/concepts
export async function getConcepts(courseId = getActiveCourseId()): Promise<Concept[]> {
  return getState(courseId).concepts;
}

// GET /api/concepts?recent={limit}
export async function getRecentConcepts(
  limit: number = RECENT_CONCEPTS_LIMIT,
  courseId = getActiveCourseId(),
): Promise<Concept[]> {
  return getState(courseId).concepts.slice(-limit);
}

// GET /api/concepts/{id}
export async function getConceptDetail(
  id: string,
  courseId = getActiveCourseId(),
): Promise<ConceptDetail | null> {
  const concept = getState(courseId).conceptById.get(id);

  return concept ? buildConceptDetail(concept) : null;
}

// GET /api/knowledge/insights
export async function getKnowledgeInsights(
  recentLimit: number = RECENT_CONCEPTS_LIMIT,
): Promise<KnowledgeInsights> {
  const { concepts } = getState();
  const insights = concepts.map(toInsight);

  return {
    totalConcepts: concepts.length,
    totalRelations: graphEdges.length,
    mostConnected: [...insights].sort((a, b) => b.connections - a.connections),
    recentlyAdded: insights.slice(-recentLimit).reverse(),
    crossArea: insights
      .filter((c) => c.connectedAreas.length > 0)
      .sort((a, b) => b.connectedAreas.length - a.connectedAreas.length),
    unconnected: insights.filter((c) => c.connections === 0),
  };
}

// The graph structure never depends on progress, so it is built once per scope
// and keeps its identity (the canvas layout is keyed on it). Only the active
// node follows the learner's current concept.
const graphStructures = new Map<string, GraphStructure>();
const graphViews = new Map<string, GraphData>();

function getGraphStructure(areaId: string | undefined, courseId: string): GraphStructure {
  const key = `${courseId}|${areaId ?? ""}`;
  const cached = graphStructures.get(key);

  if (cached) {
    return cached;
  }

  const { conceptById, concepts } = getState(courseId);
  const inArea = (id: string) => conceptById.get(id)?.areaId === areaId;
  const edges = areaId
    ? graphEdges.filter((e) => inArea(e.source) || inArea(e.target))
    : graphEdges;
  const scopeIds = new Set(edges.flatMap((e) => [e.source, e.target]));
  const structure: GraphStructure = {
    nodes: concepts
      .filter((c) => scopeIds.has(c.id))
      .map((c) => ({ id: c.id, label: c.title, area: toLink(c).area })),
    edges,
  };

  graphStructures.set(key, structure);

  return structure;
}

// GET /api/graph?areaId={areaId}
// Scoped to an area, the graph keeps every relation touching it, so concepts
// of other areas appear as the bridges leaving the area.
export async function getGraph(areaId?: string, courseId = getActiveCourseId()): Promise<GraphData> {
  const structure = getGraphStructure(areaId, courseId);
  const { currentConcept, conceptById } = getState(courseId);
  const activeNodeId = structure.nodes.some((n) => n.id === currentConcept.id)
    ? currentConcept.id
    : structure.nodes.find(
        (n) => conceptById.get(n.id)?.status === "IN_PROGRESS",
      )?.id;
  const key = `${courseId}|${areaId ?? ""}|${activeNodeId ?? ""}`;
  const cached = graphViews.get(key);

  if (cached) {
    return cached;
  }

  const view: GraphData = { ...structure, activeNodeId };

  graphViews.set(key, view);

  return view;
}
