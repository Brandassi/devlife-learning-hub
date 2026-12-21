import { fetchLearningFocusTotal } from "../persistence/learningEventDispatcher";
import { getActiveCourseId } from "./courseService";
import { getConcepts, getKnowledgeAreas } from "./knowledgeService";
import { getProgressSnapshot } from "./progressService";
import { getVideoStudySeconds } from "./videoStudyTime";

export interface CorporateModuleProgress {
  id: string;
  title: string;
  completed: number;
  total: number;
  percent: number;
}

export interface CorporateLessonProgress {
  id: string;
  title: string;
  areaTitle: string;
}

export interface CorporateAnalytics {
  courseId: string;
  completedLessons: number;
  totalLessons: number;
  focusSeconds: number;
  focusAvailable: boolean;
  videoSeconds: number;
  videoAvailable: boolean;
  inProgressLessons: number;
  inProgressLessonList: CorporateLessonProgress[];
  completedModules: number;
  totalModules: number;
  modules: CorporateModuleProgress[];
}

export async function getCorporateAnalytics(
  courseId = getActiveCourseId(),
): Promise<CorporateAnalytics> {
  const [concepts, areas] = await Promise.all([
    getConcepts(courseId),
    getKnowledgeAreas(courseId),
  ]);
  const progress = getProgressSnapshot();
  if (progress.courseId !== courseId) {
    throw new Error(`Progress belongs to course "${progress.courseId}", not "${courseId}".`);
  }
  let focusSeconds = 0;
  let focusAvailable = true;

  try {
    focusSeconds = await fetchLearningFocusTotal();
    if (!Number.isFinite(focusSeconds) || focusSeconds < 0) {
      focusAvailable = false;
      console.warn("[analytics] O serviço de foco retornou um valor inválido.");
    }
  } catch (error) {
    console.warn(
      "[analytics] Não foi possível carregar o tempo de foco.",
      error,
    );
    focusAvailable = false;
  }
  focusSeconds = focusAvailable ? Math.max(0, focusSeconds) : 0;

  const areaTitleById = new Map(areas.map((area) => [area.id, area.title]));
  const inProgressLessonList = concepts
    .filter((concept) => concept.status === "IN_PROGRESS")
    .map((concept) => ({
      id: concept.id,
      title: concept.title,
      areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
    }));
  const modules = areas.map((area) => {
    const total = Number.isFinite(area.totalConcepts)
      ? Math.max(0, area.totalConcepts)
      : 0;
    const completed = Number.isFinite(area.learnedConcepts)
      ? Math.min(Math.max(0, area.learnedConcepts), total)
      : 0;

    return {
      id: area.id,
      title: area.title,
      completed,
      total,
      percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    };
  });
  const videoSeconds = getVideoStudySeconds(concepts.map(({ id }) => id));
  const videoAvailable = Number.isFinite(videoSeconds) && videoSeconds >= 0;

  const completedLessons = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;

  return {
    courseId,
    completedLessons,
    totalLessons: concepts.length,
    focusSeconds,
    focusAvailable,
    videoSeconds: videoAvailable ? videoSeconds : 0,
    videoAvailable,
    inProgressLessons: inProgressLessonList.length,
    inProgressLessonList,
    completedModules: modules.filter(
      (module) => module.total > 0 && module.completed === module.total,
    ).length,
    totalModules: modules.length,
    modules,
  };
}
