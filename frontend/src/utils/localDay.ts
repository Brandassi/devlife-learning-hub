// Calendar days in the learner's local time, as "YYYY-MM-DD" strings: what the
// study timeline groups by, so an evening session belongs to that evening's
// day and not to the next day in UTC.

const pad = (part: number) => String(part).padStart(2, "0");

export function toLocalDay(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);

  return new Date(year, month - 1, date);
}

export function addDays(day: string, days: number): string {
  const date = parseLocalDay(day);

  date.setDate(date.getDate() + days);

  return toLocalDay(date);
}
