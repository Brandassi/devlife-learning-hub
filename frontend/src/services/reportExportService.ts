import { effectiveStreak } from "./incidentLabService";
import { loadGovernanceMetrics } from "./governanceMetrics";
import type { GovernanceMetrics } from "./governanceMetrics";
import { PLAYBOOK_CHAPTERS } from "./architecturePlaybookService";
import { fetchLearningFocusTotal } from "../persistence/learningEventDispatcher";
import type { ManagerFeedbackRecord } from "./managerService";

// Dados do Relatório Executivo de Evolução Técnica (Dossiê 1:1). Reúne o que a plataforma sabe do colaborador
// e diz, seção a seção, quando um dado não está disponível em vez de apresentar zeros enganosos.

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
  exerciseMasteryPercent: number | null;
  modules: readonly ReportTrailModule[];
}

export interface ReportContext {
  // Quem está com a sessão aberta: só os dados guardados neste navegador ou ligados à sessão são dele.
  currentUserId: string;
  collaboratorName: string;
  courseTitle: string;
  trail: ReportTrail;
  // Se omitido, o histórico do colaborador é buscado no servidor no momento da emissão (nunca o estado da tela).
  feedbackHistory?: readonly ManagerFeedbackRecord[];
  now?: Date;
  fetchFocusSeconds?: () => Promise<number>;
  fetchVideoSeconds?: () => number;
  // Governança e War Room do colaborador: do servidor, igual em qualquer dispositivo.
  fetchGovernanceMetrics?: (userId: string, isOwn: boolean) => Promise<GovernanceMetrics>;
  fetchFeedbackHistory?: (userId: string) => Promise<ManagerFeedbackRecord[]>;
}

export interface ReportSection<T> {
  available: boolean;
  // Quando indisponível, o motivo apresentado no dossiê.
  note: string | null;
  data: T | null;
}

export interface ExecutiveReportData {
  generatedAt: string;
  isOwnData: boolean;
  collaborator: { name: string };
  courseTitle: string;
  trail: ReportTrail;
  studyTime: ReportSection<{ seconds: number; label: string }>;
  videoStudyTime: ReportSection<{ seconds: number; label: string }>;
  playbook: { unlockedCount: number; completedCount: number; totalChapters: number };
  incidents: ReportSection<{ resolvedCount: number; totalCount: number; streak: number; firstAttemptAccuracyPercent: number | null }>;
  governance: ReportSection<{
    auditedContracts: number;
    totalContracts: number;
    auditAccuracyPercent: number | null;
    activities: GovernanceMetrics["activities"];
  }>;
  feedback: { totalCount: number; unavailableReason: string | null };
}

const STUDY_TIME_OWN_ONLY_NOTE =
  "O tempo líquido de estudo só pode ser consultado pelo próprio colaborador, a partir da sessão dele.";
const GOVERNANCE_UNAVAILABLE_NOTE =
  "As métricas de governança e de chamados não puderam ser carregadas do servidor no momento.";

export function formatStudyDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "Sem tempo registrado";
  }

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
  let unlockedCount = 1;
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

  return { unlockedCount, completedCount, totalChapters: PLAYBOOK_CHAPTERS.length + 1 };
}

function unavailable<T>(note: string): ReportSection<T> {
  return { available: false, note, data: null };
}

function safeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function safePercent(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

function sanitizeTrail(trail: ReportTrail): ReportTrail {
  const modules = trail.modules.map((module) => {
    const total = safeCount(module.total);
    const completed = Math.min(safeCount(module.completed), total);
    return {
      id: module.id,
      title: module.title,
      completed,
      total,
      percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    };
  });
  const totalLessons = safeCount(trail.totalLessons);
  const completedLessons = Math.min(safeCount(trail.completedLessons), totalLessons);
  const totalModules = safeCount(trail.totalModules);
  const completedModules = Math.min(safeCount(trail.completedModules), totalModules);

  return {
    progressPercent: totalLessons === 0
      ? 0
      : Math.round((completedLessons / totalLessons) * 1000) / 10,
    completedLessons,
    totalLessons,
    completedModules,
    totalModules,
    exerciseMasteryPercent:
      trail.exerciseMasteryPercent === null
        ? null
        : safePercent(trail.exerciseMasteryPercent),
    modules,
  };
}

export async function buildExecutiveReportData(userId: string, context: ReportContext): Promise<ExecutiveReportData> {
  const now = context.now ?? new Date();
  const isOwnData = userId === context.currentUserId;
  const trail = sanitizeTrail(context.trail);

  let studyTime: ExecutiveReportData["studyTime"] = unavailable(STUDY_TIME_OWN_ONLY_NOTE);
  let videoStudyTime: ExecutiveReportData["videoStudyTime"] = unavailable(STUDY_TIME_OWN_ONLY_NOTE);
  let incidents: ExecutiveReportData["incidents"] = unavailable(GOVERNANCE_UNAVAILABLE_NOTE);
  let governance: ExecutiveReportData["governance"] = unavailable(GOVERNANCE_UNAVAILABLE_NOTE);

  if (isOwnData) {
    try {
      const rawSeconds = await (context.fetchFocusSeconds ?? fetchLearningFocusTotal)();
      if (!Number.isFinite(rawSeconds) || rawSeconds < 0) {
        throw new Error("O serviço de foco retornou um valor inválido.");
      }
      const seconds = safeCount(rawSeconds);
      studyTime = { available: true, note: null, data: { seconds, label: formatStudyDuration(seconds) } };
    } catch (error) {
      console.warn("[report] Não foi possível carregar o tempo líquido de estudo:", error);
      studyTime = unavailable("O tempo líquido de estudo não pôde ser carregado do servidor no momento.");
    }

    try {
      const rawSeconds = context.fetchVideoSeconds?.() ?? 0;
      if (!Number.isFinite(rawSeconds) || rawSeconds < 0) {
        throw new Error("O serviço de vídeo retornou um valor inválido.");
      }
      const seconds = safeCount(rawSeconds);
      videoStudyTime = { available: true, note: null, data: { seconds, label: formatStudyDuration(seconds) } };
    } catch (error) {
      console.warn("[report] Não foi possível carregar o tempo de vídeo:", error);
      videoStudyTime = unavailable("O tempo de vídeo não pôde ser carregado nesta sessão.");
    }
  }

  try {
    const metrics = await (context.fetchGovernanceMetrics ?? loadGovernanceMetrics)(userId, isOwnData);
    incidents = {
      available: true,
      note: metrics.incidents.streakUnreadable
        ? "A sequência de dias resolvidos não pôde ser lida neste navegador."
        : null,
      data: {
        resolvedCount: Math.min(safeCount(metrics.incidents.resolvedCount), safeCount(metrics.incidents.totalCount)),
        totalCount: safeCount(metrics.incidents.totalCount),
        streak: safeCount(effectiveStreak(metrics.incidents.streak, now)),
        firstAttemptAccuracyPercent:
          metrics.incidents.firstAttemptAccuracyPercent === null ||
          metrics.incidents.firstAttemptAccuracyPercent === undefined ||
          !Number.isFinite(metrics.incidents.firstAttemptAccuracyPercent)
            ? null
            : safePercent(metrics.incidents.firstAttemptAccuracyPercent),
      },
    };
    governance = {
      available: true,
      note: null,
      data: {
        auditedContracts: Math.min(safeCount(metrics.audits.auditedCount), safeCount(metrics.audits.totalCount)),
        totalContracts: safeCount(metrics.audits.totalCount),
        auditAccuracyPercent:
          metrics.audits.accuracyPercent === null ||
          metrics.audits.accuracyPercent === undefined ||
          !Number.isFinite(metrics.audits.accuracyPercent)
            ? null
            : safePercent(metrics.audits.accuracyPercent),
        activities: metrics.activities
          ? { ...metrics.activities, lintedCount: safeCount(metrics.activities.lintedCount) }
          : null,
      },
    };
  } catch (error) {
    console.warn("[report] Não foi possível carregar as métricas de governança:", error);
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
  return {
    generatedAt: now.toISOString(),
    isOwnData,
    collaborator: { name: context.collaboratorName },
    courseTitle: context.courseTitle,
    trail,
    studyTime,
    videoStudyTime,
    playbook: summarizePlaybook(trail.modules),
    incidents,
    governance,
    feedback: {
      totalCount: history.length,
      unavailableReason: feedbackUnavailableReason,
    },
  };
}

export interface ExecutiveReportExport {
  title: string;
  generatedAt: string;
  collaborator: string;
  course: string;
  lessonsCompleted: number;
  lessonsTotal: number;
  trailPercent: number;
  modulesCompleted: number;
  modulesTotal: number;
  exerciseAccuracyPercent: number | null;
  focusSeconds: number | null;
  videoSeconds: number | null;
  playbookUnlocked: number;
  playbookTotal: number;
  incidentsResolved: number | null;
  incidentsTotal: number | null;
  incidentAccuracyPercent: number | null;
  auditsCompleted: number | null;
  auditsTotal: number | null;
  auditAccuracyPercent: number | null;
  modules: Array<{ name: string; completed: number; total: number; percent: number }>;
}

export function buildExecutiveReportExport(data: ExecutiveReportData): ExecutiveReportExport {
  return {
    title: "Relatório Executivo de Evolução Técnica",
    generatedAt: data.generatedAt,
    collaborator: data.collaborator.name,
    course: data.courseTitle,
    lessonsCompleted: data.trail.completedLessons,
    lessonsTotal: data.trail.totalLessons,
    trailPercent: data.trail.progressPercent,
    modulesCompleted: data.trail.completedModules,
    modulesTotal: data.trail.totalModules,
    exerciseAccuracyPercent: data.trail.exerciseMasteryPercent,
    focusSeconds: data.studyTime.data?.seconds ?? null,
    videoSeconds: data.videoStudyTime.data?.seconds ?? null,
    playbookUnlocked: data.playbook.unlockedCount,
    playbookTotal: data.playbook.totalChapters,
    incidentsResolved: data.incidents.data?.resolvedCount ?? null,
    incidentsTotal: data.incidents.data?.totalCount ?? null,
    incidentAccuracyPercent: data.incidents.data?.firstAttemptAccuracyPercent ?? null,
    auditsCompleted: data.governance.data?.auditedContracts ?? null,
    auditsTotal: data.governance.data?.totalContracts ?? null,
    auditAccuracyPercent: data.governance.data?.auditAccuracyPercent ?? null,
    modules: data.trail.modules.map(({ title, completed, total, percent }) => ({
      name: title,
      completed,
      total,
      percent,
    })),
  };
}

export function serializeExecutiveReportJson(data: ExecutiveReportData): string {
  return JSON.stringify(buildExecutiveReportExport(data), null, 2);
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "Indisponível" : String(value);
  const firstCharacter = text.trimStart().replace(/^\uFEFF/, "")[0];
  const safe = firstCharacter && ["=", "+", "-", "@"].includes(firstCharacter)
    ? `'${text}`
    : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function serializeExecutiveReportCsv(data: ExecutiveReportData): string {
  const report = buildExecutiveReportExport(data);
  const rows: Array<[string, string | number | null]> = [
    ["Relatório", report.title],
    ["Emitido em", report.generatedAt],
    ["Colaborador", report.collaborator],
    ["Trilha", report.course],
    ["Aulas concluídas", report.lessonsCompleted],
    ["Total de aulas", report.lessonsTotal],
    ["Conclusão da trilha (%)", report.trailPercent],
    ["Módulos concluídos", report.modulesCompleted],
    ["Total de módulos", report.modulesTotal],
    ["Assertividade em exercícios (%)", report.exerciseAccuracyPercent],
    ["Tempo de foco (segundos)", report.focusSeconds],
    ["Tempo de vídeo (segundos)", report.videoSeconds],
    ["Capítulos do Playbook desbloqueados", report.playbookUnlocked],
    ["Total de capítulos do Playbook", report.playbookTotal],
    ["Incidentes mitigados", report.incidentsResolved],
    ["Total de incidentes", report.incidentsTotal],
    ["Assertividade em incidentes (%)", report.incidentAccuracyPercent],
    ["Contratos OpenAPI auditados", report.auditsCompleted],
    ["Total de contratos OpenAPI", report.auditsTotal],
    ["Precisão das auditorias (%)", report.auditAccuracyPercent],
    ...report.modules.map((module) => [
      `Módulo: ${module.name}`,
      `${module.completed}/${module.total} aulas (${module.percent}%)`,
    ] as [string, string]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function downloadExecutiveReport(
  data: ExecutiveReportData,
  format: "csv" | "json",
): void {
  const content = format === "csv"
    ? serializeExecutiveReportCsv(data)
    : serializeExecutiveReportJson(data);
  const mimeType = format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  try {
    anchor.href = url;
    anchor.download = `relatorio-executivo.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
