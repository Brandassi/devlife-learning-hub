import { colors } from "../theme";
import type { ReviewPriority, ReviewReason } from "../types/Review";

export const priorityMeta: Record<
  ReviewPriority,
  { label: string; color: string }
> = {
  urgent: { label: "Urgente", color: "#FF6B5E" },
  high: { label: "Alta", color: colors.warning },
  medium: { label: "Média", color: "#E5B567" },
  low: { label: "Baixa", color: colors.textSecondary },
};

export const reasonLabels: Record<ReviewReason, string> = {
  "low-score": "Pontuação de revisão baixa",
  "accuracy-drop": "Acertos na prática diminuíram",
  forgotten: "Provavelmente esquecido",
  "failed-review": "Última revisão não foi aprovada",
};

export function formatStudyTime(seconds: number): string {
  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m`;
  }

  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
