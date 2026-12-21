import type { GuidedSession, StepStatus } from "../types/GuidedSession";

const STORAGE_KEY = "devlife.session.v1";
const STATUSES: readonly StepStatus[] = ["pending", "current", "completed", "skipped", "resolved"];
const listeners = new Set<() => void>();

function isSession(value: unknown): value is GuidedSession {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const stored = value as Partial<GuidedSession>;

  return (
    stored.version === 1 &&
    typeof stored.id === "string" &&
    typeof stored.startedAt === "number" &&
    typeof stored.currentIndex === "number" &&
    Array.isArray(stored.steps) &&
    stored.steps.every(
      (step) =>
        typeof step?.id === "string" &&
        typeof step.action?.conceptId === "string" &&
        STATUSES.includes(step.status) &&
        typeof step.activeMs === "number",
    )
  );
}

function read(): GuidedSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const stored: unknown = raw === null ? null : JSON.parse(raw);

    return isSession(stored) ? stored : null;
  } catch {
    return null;
  }
}

export let session: GuidedSession | null =
  typeof window === "undefined" ? null : read();

function write(): void {
  try {
    if (session === null) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // The session remains available in memory if this tab cannot use storage.
  }
}

export function getGuidedSession(): GuidedSession | null {
  return session;
}

export function subscribeToGuidedSession(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function replaceGuidedSession(next: GuidedSession | null): void {
  session = next;
}

export function setGuidedSession(next: GuidedSession | null): void {
  if (next !== session) {
    session = next;
    publishGuidedSession();
  }
}

export function publishGuidedSession(): void {
  write();
  listeners.forEach((listener) => listener());
}
