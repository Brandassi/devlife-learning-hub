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
  videoSeconds: number;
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

  try {
    focusSeconds = await fetchLearningFocusTotal();
  } catch (error) {
    console.warn(
      "[analytics] Não foi possível carregar o tempo de foco; usando zero.",
      error,
    );
  }

  const areaTitleById = new Map(areas.map((area) => [area.id, area.title]));
  const inProgressLessonList = concepts
    .filter((concept) => concept.status === "IN_PROGRESS")
    .map((concept) => ({
      id: concept.id,
      title: concept.title,
      areaTitle: areaTitleById.get(concept.areaId) ?? concept.areaId,
    }));
  const modules = areas.map((area) => ({
    id: area.id,
    title: area.title,
    completed: area.learnedConcepts,
    total: area.totalConcepts,
    percent:
      area.totalConcepts === 0
        ? 0
        : Math.round((area.learnedConcepts / area.totalConcepts) * 100),
  }));

  const completedLessons = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;

  return {
    courseId,
    completedLessons,
    totalLessons: concepts.length,
    focusSeconds,
    videoSeconds: getVideoStudySeconds(concepts.map(({ id }) => id)),
    inProgressLessons: inProgressLessonList.length,
    inProgressLessonList,
    completedModules: modules.filter(
      (module) => module.total > 0 && module.completed === module.total,
    ).length,
    totalModules: modules.length,
    modules,
  };
}
