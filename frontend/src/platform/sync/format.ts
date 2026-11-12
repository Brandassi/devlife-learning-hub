// "agora mesmo", "há 2 minutos", "há 3 horas", "há 2 dias"; "nunca" without a date.
export function formatRelative(iso: string | null, nowMs: number): string {
  if (iso === null) {
    return "nunca";
  }

  const seconds = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 1000));

  if (seconds < 45) {
    return "agora mesmo";
  }

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `há ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  }

  const hours = Math.round(minutes / 60);

  if (hours < 24) {
    return `há ${hours} ${hours === 1 ? "hora" : "horas"}`;
  }

  const days = Math.round(hours / 24);

  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

// "10:15" for today, "09/11 10:15" for another day.
export function formatClock(iso: string, nowMs: number): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const sameDay = new Date(nowMs).toDateString() === date.toDateString();

  return sameDay
    ? time
    : `${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${time}`;
}

// "2026-11-10" in the learner's day.
export function formatDay(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDelay(ms: number): string {
  const minutes = Math.round(ms / 60_000);

  if (ms < 60_000) {
    return `${Math.max(1, Math.round(ms / 1000))} s`;
  }

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
