import { getDailyIncidentHistory, getDailyIncidentStreak, getIncidentResolutions, INCIDENT_SCENARIOS } from "./incidentLabService";
import { getGovernanceInboxSummary } from "./apiApprovalService";
import { getAuditedContractsSummary } from "./apiGovernanceService";
import { PLAYBOOK_CHAPTERS } from "./architecturePlaybookService";
import { fetchLearningFocusTotal } from "../persistence/learningEventDispatcher";
import type { ManagerFeedbackRecord } from "./managerService";

// Dados do Relatório Executivo de Evolução Técnica (Dossiê 1:1). Reúne o que a plataforma sabe do colaborador
// e diz, seção a seção, quando um dado não está disponível em vez de apresentar zeros enganosos.

// Cabeçalho institucional definido para o dossiê.
export const REPORT_JOB_TITLE = "Aprendiz Assist Administrativo";
export const REPORT_DEPARTMENT = "Plataforma Core / Tecnologia";
export const REPORT_FEEDBACK_LIMIT = 6;

export interface ReportTrailModule {
  id: string;
  title: string;
  completed: number;
  total: number;
  percent: number;
}

export interface ReportTrail {
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
  completedModules: number;
  totalModules: number;
  exerciseMasteryPercent: number;
  modules: readonly ReportTrailModule[];
}

export interface ReportContext {
  // Quem está com a sessão aberta: só os dados guardados neste navegador ou ligados à sessão são dele.
  currentUserId: string;
  collaboratorName: string;
  collaboratorEmail?: string;
  courseTitle: string;
  trail: ReportTrail;
  // Se omitido, o histórico do colaborador é buscado no servidor no momento da emissão (nunca o estado da tela).
  feedbackHistory?: readonly ManagerFeedbackRecord[];
  now?: Date;
  fetchFocusSeconds?: () => Promise<number>;
  fetchFeedbackHistory?: (userId: string) => Promise<ManagerFeedbackRecord[]>;
}

export interface ReportSection<T> {
  available: boolean;
  // Quando indisponível, o motivo apresentado no dossiê.
  note: string | null;
  data: T | null;
}

export interface ExecutiveReportData {
  userId: string;
  generatedAt: string;
  isOwnData: boolean;
  collaborator: { name: string; email: string | null; jobTitle: string; department: string };
  courseTitle: string;
  trail: ReportTrail;
  studyTime: ReportSection<{ seconds: number; label: string }>;
  playbook: { unlockedCount: number; completedCount: number; totalChapters: number };
  incidents: ReportSection<{ resolvedCount: number; totalCount: number; streak: number }>;
  governance: ReportSection<{
    inboxResolved: number;
    inboxTotal: number;
    auditedContracts: number;
    totalContracts: number;
    accuracyPercent: number | null;
  }>;
  feedback: { entries: ManagerFeedbackRecord[]; totalCount: number; unavailableReason: string | null };
}

const NOT_SHARED_NOTE =
  "Registrado apenas no navegador do próprio colaborador e ainda não sincronizado: não está disponível neste relatório.";

export function formatStudyDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return minutes === 0 && seconds > 0 ? `${seconds} s` : `${minutes} min`;
  }
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

// Capítulos do Playbook desbloqueados pelo avanço na trilha: um capítulo abre quando o módulo tem aula concluída.
export function summarizePlaybook(modules: readonly ReportTrailModule[]): {
  unlockedCount: number;
  completedCount: number;
  totalChapters: number;
} {
  const byId = new Map(modules.map((module) => [module.id, module]));
  let unlockedCount = 0;
  let completedCount = 0;

  for (const chapter of PLAYBOOK_CHAPTERS) {
    const module = byId.get(chapter.moduleId);
    if (module && module.completed > 0) {
      unlockedCount += 1;
    }
    if (module && module.total > 0 && module.completed === module.total) {
      completedCount += 1;
    }
  }

  return { unlockedCount, completedCount, totalChapters: PLAYBOOK_CHAPTERS.length };
}

function unavailable<T>(note: string): ReportSection<T> {
  return { available: false, note, data: null };
}

export async function buildExecutiveReportData(userId: string, context: ReportContext): Promise<ExecutiveReportData> {
  const now = context.now ?? new Date();
  const isOwnData = userId === context.currentUserId;

  let studyTime: ExecutiveReportData["studyTime"] = unavailable(NOT_SHARED_NOTE);
  let incidents: ExecutiveReportData["incidents"] = unavailable(NOT_SHARED_NOTE);
  let governance: ExecutiveReportData["governance"] = unavailable(NOT_SHARED_NOTE);

  if (isOwnData) {
    try {
      const seconds = await (context.fetchFocusSeconds ?? fetchLearningFocusTotal)();
      studyTime = { available: true, note: null, data: { seconds, label: formatStudyDuration(seconds) } };
    } catch (error) {
      console.warn("[report] Não foi possível carregar o tempo líquido de estudo:", error);
      studyTime = unavailable("O tempo líquido de estudo não pôde ser carregado do servidor no momento.");
    }

    const resolutions = getIncidentResolutions();
    let streak = 0;
    let incidentNote: string | null = null;
    try {
      streak = getDailyIncidentStreak(getDailyIncidentHistory(), now);
    } catch (error) {
      console.error("[report] Histórico de resoluções diárias inválido:", error);
      incidentNote = "A sequência de dias resolvidos não pôde ser lida neste navegador.";
    }
    incidents = {
      available: true,
      note: incidentNote,
      data: {
        resolvedCount: INCIDENT_SCENARIOS.filter((scenario) => resolutions[scenario.id]?.resolved).length,
        totalCount: INCIDENT_SCENARIOS.length,
        streak,
      },
    };

    const inbox = getGovernanceInboxSummary();
    const audits = getAuditedContractsSummary();
    governance = {
      available: true,
      note: null,
      data: {
        inboxResolved: inbox.resolvedCount,
        inboxTotal: inbox.totalCount,
        auditedContracts: audits.auditedCount,
        totalContracts: audits.totalCount,
        accuracyPercent: inbox.resolvedCount > 0 ? inbox.accuracyPercent : null,
      },
    };
  }

  let history: readonly ManagerFeedbackRecord[] = context.feedbackHistory ?? [];
  let feedbackUnavailableReason: string | null = null;
  if (context.feedbackHistory === undefined) {
    try {
      const load =
        context.fetchFeedbackHistory ??
        (async (id: string) => (await import("./managerService")).loadManagerFeedbackHistory(id));
      history = await load(userId);
    } catch (error) {
      console.warn("[report] Não foi possível carregar o mural de alinhamento:", error);
      feedbackUnavailableReason = "O histórico do mural de alinhamento 1:1 não pôde ser carregado no momento.";
    }
  }
  const newestFirst = [...history].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return {
    userId,
    generatedAt: now.toISOString(),
    isOwnData,
    collaborator: {
      name: context.collaboratorName,
      email: context.collaboratorEmail ?? null,
      jobTitle: REPORT_JOB_TITLE,
      department: REPORT_DEPARTMENT,
    },
    courseTitle: context.courseTitle,
    trail: context.trail,
    studyTime,
    playbook: summarizePlaybook(context.trail.modules),
    incidents,
    governance,
    feedback: {
      entries: newestFirst.slice(0, REPORT_FEEDBACK_LIMIT),
      totalCount: newestFirst.length,
      unavailableReason: feedbackUnavailableReason,
    },
  };
}
