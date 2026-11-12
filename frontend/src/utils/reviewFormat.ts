import { LOCALE } from "../i18n/ptBR";
import { colors } from "../theme";
import type { ReviewPriority, ReviewReason } from "../types/Review";

const DAY_MS = 24 * 60 * 60 * 1000;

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

export function formatDate(iso: string | null): string {
  if (iso === null) {
    return "Nunca";
  }

  return new Date(iso).toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatNextReview(
  iso: string | null,
  nowMs: number = Date.now(),
): string {
  if (iso === null) {
    return "—";
  }

  const days = Math.ceil((Date.parse(iso) - nowMs) / DAY_MS);

  if (days <= 0) {
    return "Agora";
  }

  if (days === 1) {
    return "Amanhã";
  }

  return `Em ${days} dias · ${formatDate(iso)}`;
}

export function formatStudyTime(seconds: number): string {
  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m`;
  }

  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
