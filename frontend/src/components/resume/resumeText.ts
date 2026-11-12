// The wording of the smart resume card. The engine (services/resumeEngine.ts)
// only produces a state and numbers.

// "hoje", "ontem" or "há 3 dias"; null when there was never any activity.
export function sinceText(days: number | null): string | null {
  if (days === null) {
    return null;
  }

  if (days <= 0) {
    return "hoje";
  }

  return days === 1 ? "ontem" : `há ${days} dias`;
}

// What is left of a lesson, in minutes, from how much was watched.
export function lessonMinutesLeft(lessonMinutes: number, watchedPercent: number): number | null {
  if (lessonMinutes <= 0) {
    return null;
  }

  return Math.max(1, Math.ceil(lessonMinutes * (1 - watchedPercent / 100)));
}
