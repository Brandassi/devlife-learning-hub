import { fetchLearningFocusTotal } from "../persistence/learningEventDispatcher";
import { getConcepts, getKnowledgeAreas } from "./knowledgeService";

export interface CorporateModuleProgress {
  id: string;
  title: string;
  completed: number;
  total: number;
  percent: number;
}

export interface CorporateAnalytics {
  completedLessons: number;
  totalLessons: number;
  focusSeconds: number;
  inProgressLessons: number;
  modules: CorporateModuleProgress[];
}

export async function getCorporateAnalytics(): Promise<CorporateAnalytics> {
  const [concepts, areas, focusSeconds] = await Promise.all([
    getConcepts(),
    getKnowledgeAreas(),
    fetchLearningFocusTotal(),
  ]);
  const completedLessons = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;

  return {
    completedLessons,
    totalLessons: concepts.length,
    focusSeconds,
    inProgressLessons: concepts.filter(
      (concept) => concept.status === "IN_PROGRESS",
    ).length,
    modules: areas.map((area) => ({
      id: area.id,
      title: area.title,
      completed: area.learnedConcepts,
      total: area.totalConcepts,
      percent:
        area.totalConcepts === 0
          ? 0
          : Math.round((area.learnedConcepts / area.totalConcepts) * 100),
    })),
  };
}
