import { LOCALE, countOf, plural } from "../../i18n/ptBR";
import type { FeedItem } from "../../types/Timeline";
import { addDays, parseLocalDay } from "../../utils/localDay";

// The wording of the study timeline.

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const shortDayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
});
const fullDayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

// "Hoje", "Ontem", or "qui., 5 de nov.".
export function formatFeedDay(date: string, today: string): string {
  if (date === today) {
    return "Hoje";
  }

  if (date === addDays(today, -1)) {
    return "Ontem";
  }

  return dayFormat.format(parseLocalDay(date));
}

// "05/11".
export function formatShortDay(date: string): string {
  return shortDayFormat.format(parseLocalDay(date));
}

// "5 de nov. de 2026".
export function formatFullDay(iso: string): string {
  return fullDayFormat.format(new Date(iso));
}

// "14:32".
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

// "2 h 15 min", "45 min".
export function formatLessonTime(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours === 0) {
    return `${minutes} min`;
  }

  return `${hours} h ${String(minutes % 60).padStart(2, "0")} min`;
}

// How a window compares with the one before it.
export function describeTrend(
  current: number,
  previous: number,
  days: number,
): string {
  const difference = current - previous;

  if (current === 0 && previous === 0) {
    return `Sem conclusões também nos ${days} dias anteriores`;
  }

  if (difference === 0) {
    return `Igual aos ${days} dias anteriores`;
  }

  return `${difference > 0 ? "+" : "−"}${Math.abs(difference)} em relação aos ${days} dias anteriores`;
}

// The sentence of a feed item, without the concept (shown apart as a link).
export function describeFeedItem(item: FeedItem): string {
  switch (item.kind) {
    case "lesson-completed":
      return "Concluiu a aula";
    case "lesson-started":
      return "Começou a aula";
    case "exercises": {
      const answered = item.answered ?? 0;
      const correct = item.correct ?? 0;

      return `Respondeu ${countOf(answered, "exercício", "exercícios")} · ${countOf(correct, "correto", "corretos")}`;
    }
    case "review":
      return `Revisão ${item.outcome === "passed" ? "aprovada" : "com mais a revisar"} · ${item.reviewCorrect ?? 0}/${item.reviewTotal ?? 0} ${plural(item.reviewTotal ?? 0, "correta", "corretas")}`;
  }
}
