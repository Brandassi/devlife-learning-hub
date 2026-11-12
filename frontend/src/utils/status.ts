import { colors } from "../theme";
import type { ConceptStatus } from "../types/Concept";

export interface StatusMeta {
  label: string;
  color: string;
}

export const conceptStatusMeta: Record<ConceptStatus, StatusMeta> = {
  NOT_STARTED: { label: "Não iniciado", color: colors.textSecondary },
  IN_PROGRESS: { label: "Em andamento", color: colors.accent },
  COMPLETED: { label: "Concluído", color: colors.success },
  REVIEW_NEEDED: { label: "Revisão necessária", color: colors.warning },
};

// A video counts as watched from this percentage on.
export const COMPLETION_THRESHOLD = 95;

// 0% -> NOT_STARTED, 1%-94% -> IN_PROGRESS, 95%-100% -> COMPLETED.
export function statusFromWatchedPercent(percent: number): ConceptStatus {
  if (percent >= COMPLETION_THRESHOLD) {
    return "COMPLETED";
  }

  return percent > 0 ? "IN_PROGRESS" : "NOT_STARTED";
}

// Concepts the learner already went through; a pending review does not undo it.
export function isLearned(status: ConceptStatus): boolean {
  return status === "COMPLETED" || status === "REVIEW_NEEDED";
}

export function getProgressMeta(progress: number): StatusMeta {
  if (progress >= 100) {
    return { label: "Dominado", color: colors.success };
  }

  if (progress > 0) {
    return { label: "Em andamento", color: colors.accent };
  }

  return { label: "Não iniciado", color: colors.textSecondary };
}
