import type { RemoteUserProgress } from "../platform/auth/userService";
import type { ConceptStatus } from "../types/Concept";
import type { Course } from "../types/Course";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import {
  concepts as generatedConcepts,
  knowledgeAreas as generatedAreas,
} from "./generatedData";
import type { StoredChallengeResult } from "./lessonChallengeService";

interface AnalyticsConcept {
  id: string;
  title: string;
  areaId: string;
}

interface AnalyticsArea {
  id: string;
  title: string;
}

export interface StudentLessonItem {
  id: string;
  title: string;
  order: number;
  status: ConceptStatus;
  exerciseValidated: boolean;
  exerciseAccuracy: number | null;
}

export interface StudentModuleMetric {
  id: string;
  title: string;
  completed: number;
  inProgress: number;
  total: number;
  percent: number;
  status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED";
  lessons: StudentLessonItem[];
}

export interface StudentProgressAnalytics {
  available: boolean;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  completedModules: number;
  totalModules: number;
  currentLessonTitle: string;
  currentLessonModule: string;
  exerciseMasteryPercent: number | null;
  completedChallengesCount: number;
  totalAttemptedChallenges: number;
  modules: StudentModuleMetric[];
}

function normalizeStatus(
  rawStatus: string | undefined,
  watchedPercent = 0,
  currentTime = 0,
): ConceptStatus {
  if (rawStatus === "COMPLETED" || rawStatus === "REVIEW_NEEDED" || watchedPercent >= 98) {
    return "COMPLETED";
  }
  if (rawStatus === "IN_PROGRESS" || watchedPercent > 0 || currentTime > 0) {
    return "IN_PROGRESS";
  }
  return "NOT_STARTED";
}

function getCourseStructure(course: Course | null): {
  concepts: AnalyticsConcept[];
  areas: AnalyticsArea[];
} {
  if (!course) {
    return { concepts: [], areas: [] };
  }
  if (course.id === DEFAULT_COURSE_ID) {
    return { concepts: generatedConcepts, areas: generatedAreas };
  }

  const modules = course.modules ?? [];
  const firstModuleId = modules[0]?.id ?? "unassigned-module";
  const moduleIds = new Set(modules.map((module) => module.id));
  const areas = modules.length > 0
    ? modules
    : (course.lessons?.length ?? 0) > 0
      ? [{ id: firstModuleId, title: "Módulo 1" }]
      : [];
  const areaIds = new Set(areas.map((area) => area.id));
  const concepts = (course.lessons ?? []).map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    areaId:
      lesson.moduleId && moduleIds.has(lesson.moduleId) && areaIds.has(lesson.moduleId)
        ? lesson.moduleId
        : firstModuleId,
  }));

  return { concepts, areas };
}

export function getCourseAnalyticsConceptIds(course: Course | null): string[] {
  return getCourseStructure(course).concepts.map((concept) => concept.id);
}

const EMPTY_ANALYTICS: StudentProgressAnalytics = {
  available: false,
  completedLessons: 0,
  totalLessons: 0,
  progressPercent: 0,
  completedModules: 0,
  totalModules: 0,
  currentLessonTitle: "Dados indisponíveis",
  currentLessonModule: "A definição da trilha não está disponível neste dispositivo.",
  exerciseMasteryPercent: null,
  completedChallengesCount: 0,
  totalAttemptedChallenges: 0,
  modules: [],
};

export function computeStudentAnalytics(
  remote: RemoteUserProgress | null,
  isCurrentSessionUser: boolean,
  course: Course | null,
  localChallengeResults: ReadonlyMap<string, StoredChallengeResult> = new Map(),
): StudentProgressAnalytics {
  if (!course || !remote) {
    return EMPTY_ANALYTICS;
  }

  const { concepts, areas } = getCourseStructure(course);
  if (concepts.length === 0) {
    return { ...EMPTY_ANALYTICS, available: true };
  }

  const remoteConcepts = remote?.concepts ?? {};
  const remoteAttempts = remote?.exerciseAttempts ?? {};
  const knownConceptIds = new Set(concepts.map((concept) => concept.id));

  const attemptsByConcept = new Map<string, { total: number; correct: number }>();
  let totalCorrectExercises = 0;
  let totalAttemptedExercises = 0;

  for (const [exerciseId, attempt] of Object.entries(remoteAttempts)) {
    const strippedId = exerciseId.replace(/^pr-review-/, "").replace(/-\d+$/, "");
    const conceptId =
      attempt.conceptId ??
      (knownConceptIds.has(strippedId) ? strippedId : undefined);
    totalAttemptedExercises += 1;
    if (attempt.correct) {
      totalCorrectExercises += 1;
    }
    if (conceptId) {
      const current = attemptsByConcept.get(conceptId) ?? { total: 0, correct: 0 };
      current.total += 1;
      if (attempt.correct) {
        current.correct += 1;
      }
      attemptsByConcept.set(conceptId, current);
    }
  }

  if (isCurrentSessionUser) {
    for (const [conceptId, challenge] of localChallengeResults) {
      if (!knownConceptIds.has(conceptId)) {
        continue;
      }
      if (!attemptsByConcept.has(conceptId)) {
        attemptsByConcept.set(conceptId, {
          total: 1,
          correct: challenge.correct ? 1 : 0,
        });
        totalAttemptedExercises += 1;
        if (challenge.correct) {
          totalCorrectExercises += 1;
        }
      } else if (challenge.correct) {
        const existing = attemptsByConcept.get(conceptId);
        if (existing && existing.correct === 0) {
          existing.correct = 1;
          totalCorrectExercises += 1;
        }
      }
    }
  }

  const statusByConceptId = new Map<string, ConceptStatus>();
  for (const concept of concepts) {
    const remoteEntry = remoteConcepts[concept.id];
    statusByConceptId.set(
      concept.id,
      remoteEntry
        ? normalizeStatus(remoteEntry.status, remoteEntry.watchedPercent, remoteEntry.currentTime)
        : "NOT_STARTED",
    );
  }

  const areaTitleById = new Map(areas.map((area) => [area.id, area.title]));
  let completedLessons = 0;
  let activeConcept =
    (remote?.lastConceptId
      ? concepts.find((item) => item.id === remote.lastConceptId)
      : undefined) ?? null;

  for (const concept of concepts) {
    const status = statusByConceptId.get(concept.id) ?? "NOT_STARTED";
    if (status === "COMPLETED") {
      completedLessons += 1;
    } else if (status === "IN_PROGRESS" && activeConcept === null) {
      activeConcept = concept;
    }
  }

  if (activeConcept === null && completedLessons > 0 && completedLessons < concepts.length) {
    activeConcept =
      concepts.find(
        (concept) => (statusByConceptId.get(concept.id) ?? "NOT_STARTED") !== "COMPLETED",
      ) ?? null;
  }

  const totalLessons = concepts.length;
  const progressPercent = Math.round((completedLessons / totalLessons) * 1000) / 10;

  const modules: StudentModuleMetric[] = areas.map((area) => {
    const areaConcepts = concepts.filter((concept) => concept.areaId === area.id);
    const total = areaConcepts.length;
    let completed = 0;
    let inProgress = 0;

    const lessons: StudentLessonItem[] = areaConcepts.map((concept, index) => {
      const status = statusByConceptId.get(concept.id) ?? "NOT_STARTED";
      if (status === "COMPLETED") {
        completed += 1;
      } else if (status === "IN_PROGRESS") {
        inProgress += 1;
      }

      const challengeStats = attemptsByConcept.get(concept.id);
      const exerciseValidated = Boolean(challengeStats && challengeStats.correct > 0);
      const exerciseAccuracy =
        challengeStats && challengeStats.total > 0
          ? Math.round((challengeStats.correct / challengeStats.total) * 100)
          : null;

      return {
        id: concept.id,
        title: concept.title,
        order: index + 1,
        status,
        exerciseValidated,
        exerciseAccuracy: exerciseAccuracy === null ? null : Math.min(100, exerciseAccuracy),
      };
    });

    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
    const status: StudentModuleMetric["status"] =
      total > 0 && completed === total
        ? "COMPLETED"
        : completed > 0 || inProgress > 0
          ? "IN_PROGRESS"
          : "NOT_STARTED";

    return {
      id: area.id,
      title: area.title,
      completed,
      inProgress,
      total,
      percent,
      status,
      lessons,
    };
  });

  const completedModules = modules.filter((module) => module.status === "COMPLETED").length;
  const exerciseMasteryPercent =
    totalAttemptedExercises === 0
      ? null
      : Math.round((totalCorrectExercises / totalAttemptedExercises) * 1000) / 10;
  const currentLessonTitle =
    completedLessons >= totalLessons
      ? "Trilha concluída"
      : activeConcept
        ? activeConcept.title
        : "Não iniciada";
  const currentLessonModule =
    completedLessons >= totalLessons
      ? "Todos os módulos finalizados"
      : activeConcept
        ? `Módulo: ${areaTitleById.get(activeConcept.areaId) ?? "Área da trilha"}`
        : `Próxima: ${concepts[0]?.title ?? "Introdução"}`;

  return {
    available: true,
    completedLessons,
    totalLessons,
    progressPercent,
    completedModules,
    totalModules: modules.length,
    currentLessonTitle,
    currentLessonModule,
    exerciseMasteryPercent,
    completedChallengesCount: totalCorrectExercises,
    totalAttemptedChallenges: totalAttemptedExercises,
    modules,
  };
}
