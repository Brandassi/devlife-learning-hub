import type { GovernanceMetrics } from "./governanceMetrics";

// The numbers of the /analytics maturity view, worked out from what the platform already knows. Pure: the page loads the
// inputs (trail, playbook, War Room, governance) and this turns them into the percentages, the global index and the badges.

export interface Ratio {
  done: number;
  total: number;
  percent: number;
}

export interface MaturityInput {
  lessons: { completed: number; total: number };
  exercises: { correct: number; total: number };
  focusSeconds: number;
  playbook: { unlocked: number; total: number };
  // Null when the governance numbers could not be read at all.
  governance: GovernanceMetrics | null;
  streakDays: number;
}

export interface MaturityBadge {
  id: string;
  label: string;
  tone: "success" | "info" | "warning";
}

export interface MaturityOverview {
  lessons: Ratio;
  exercises: Ratio;
  trailPercent: number;
  focusSeconds: number;
  playbook: Ratio;
  incidents: Ratio;
  inbox: Ratio;
  audits: Ratio;
  activities: GovernanceMetrics["activities"];
  incidentAccuracyPercent: number | null;
  inboxAccuracyPercent: number;
  streakDays: number;
  // Four dimensions have equal weight; exercises are included in the trail when available.
  globalPercent: number;
  governanceAvailable: boolean;
  governanceSource: GovernanceMetrics["source"] | null;
  badges: MaturityBadge[];
}

export const PRACTICAL_COMPETENCIES: readonly string[] = [
  "Kebab-case",
  "RFC 7807 (Problem Details)",
  "Timeouts de Upstream (3000ms)",
  "Credenciais OAuth2/mTLS",
  "Idempotência",
  "BigDecimal em Cálculos Financeiros",
  "PreparedStatement contra SQL Injection",
];

export function toRatio(done: number, total: number): Ratio {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const safeDone = Number.isFinite(done) && done > 0 ? Math.min(done, safeTotal) : 0;

  return {
    done: safeDone,
    total: safeTotal,
    percent: safeTotal === 0 ? 0 : Math.round((safeDone / safeTotal) * 100),
  };
}

export function formatDays(days: number): string {
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

export function buildMaturityOverview(input: MaturityInput): MaturityOverview {
  const governance = input.governance;
  const lessons = toRatio(input.lessons.completed, input.lessons.total);
  const exercises = toRatio(input.exercises.correct, input.exercises.total);
  const playbook = toRatio(input.playbook.unlocked, input.playbook.total);
  const incidents = toRatio(governance?.incidents.resolvedCount ?? 0, governance?.incidents.totalCount ?? 0);
  const inbox = toRatio(governance?.inbox.resolvedCount ?? 0, governance?.inbox.totalCount ?? 0);
  const audits = toRatio(governance?.audits.auditedCount ?? 0, governance?.audits.totalCount ?? 0);
  const streakDays = Math.max(0, Math.floor(input.streakDays));
  const trailPercent = exercises.total > 0 ? (lessons.percent + exercises.percent) / 2 : lessons.percent;
  const activityPercent = governance?.activities ? toRatio(governance.activities.modulesCompleted, 5).percent : null;
  const governancePercent = activityPercent === null
    ? (inbox.percent + audits.percent) / 2
    : (inbox.percent + audits.percent + activityPercent) / 3;
  const percents = [trailPercent, playbook.percent, incidents.percent, governancePercent];
  const globalPercent = Math.round(percents.reduce((sum, value) => sum + value, 0) / percents.length);
  const badges: MaturityBadge[] = [];

  if (lessons.total > 0 && lessons.done === lessons.total) {
    badges.push({ id: "trail", label: "Trilha concluída", tone: "success" });
  } else if (lessons.done > 0) {
    badges.push({ id: "trail", label: "Trilha em andamento", tone: "info" });
  }

  if (playbook.total > 0 && playbook.done === playbook.total) {
    badges.push({ id: "playbook", label: "Playbook completo", tone: "success" });
  }

  if (incidents.total > 0 && incidents.done === incidents.total) {
    badges.push({ id: "war-room", label: "War Room dominado", tone: "success" });
  }

  if (inbox.total > 0 && inbox.done === inbox.total && audits.total > 0 && audits.done === audits.total) {
    badges.push({ id: "governance", label: "Governança homologada", tone: "success" });
  }

  if (streakDays > 0) {
    badges.push({ id: "streak", label: `Sequência de ${formatDays(streakDays)}`, tone: "warning" });
  }

  if (governance === null) {
    badges.push({ id: "offline", label: "Governança indisponível", tone: "warning" });
  } else if (governance.source === "local") {
    badges.push({ id: "local", label: "Dados deste navegador", tone: "info" });
  } else {
    badges.push({ id: "synced", label: "Sincronizado com o servidor", tone: "success" });
  }

  return {
    lessons,
    exercises,
    trailPercent: Math.round(trailPercent),
    focusSeconds: input.focusSeconds,
    playbook,
    incidents,
    inbox,
    audits,
    activities: governance?.activities ?? null,
    incidentAccuracyPercent: governance?.incidents.firstAttemptAccuracyPercent ?? null,
    inboxAccuracyPercent: governance?.inbox.accuracyPercent ?? 0,
    streakDays,
    globalPercent,
    governanceAvailable: governance !== null,
    governanceSource: governance?.source ?? null,
    badges,
  };
}
