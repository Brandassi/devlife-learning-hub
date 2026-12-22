import confetti from "canvas-confetti";

const CELEBRATION_COLORS = ["#30D158", "#0A84FF", "#FFD60A", "#BF5AF2", "#FF9F0A"];
const COURSE_COMPLETION_MODAL_FLAG_KEY = "devlife.course_celebrated.v2";
const LEGACY_COURSE_COMPLETION_MODAL_FLAG_KEY = "devlife.course_celebrated.v1";

const courseCompletionListeners = new Set<() => void>();
let courseCompletionModalOpen = false;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function canRenderConfetti(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof document.createElement === "function" &&
    !prefersReducedMotion()
  );
}

/**
 * Dispara confetes leves ao concluir uma aula individual.
 */
export function triggerLessonConfetti(): void {
  if (!canRenderConfetti()) {
    return;
  }

  try {
    void confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.6 },
      colors: CELEBRATION_COLORS,
      disableForReducedMotion: true,
    });
  } catch {
    // Ignora falhas de canvas em ambientes headless/SSR.
  }
}

/**
 * Dispara sequência celebratória estilo "School Pride / Canhões laterais"
 * ao atingir 100% de conclusão do curso.
 */
export function triggerCourseCompletedCelebration(): void {
  if (!canRenderConfetti()) {
    return;
  }

  const durationMs = 3500;
  const end = Date.now() + durationMs;

  const fireSideCannons = (particleCount: number) => {
    try {
      void confetti({
        particleCount,
        angle: 60,
        spread: 65,
        startVelocity: 52,
        origin: { x: 0.1, y: 0.9 },
        colors: CELEBRATION_COLORS,
        shapes: ["star", "circle"],
        disableForReducedMotion: true,
      });
      void confetti({
        particleCount,
        angle: 120,
        spread: 65,
        startVelocity: 52,
        origin: { x: 0.9, y: 0.9 },
        colors: CELEBRATION_COLORS,
        shapes: ["star", "circle"],
        disableForReducedMotion: true,
      });
    } catch {
      // Ignora falhas de canvas em ambientes headless/SSR.
    }
  };

  // Salva inicial com particleCount: 100 em ambos os canhões laterais
  fireSideCannons(100);

  const interval = window.setInterval(() => {
    if (Date.now() >= end || prefersReducedMotion()) {
      window.clearInterval(interval);
      return;
    }

    fireSideCannons(35);
  }, 450);
}

function courseCompletionFlagKey(scope: string): string {
  return `${COURSE_COMPLETION_MODAL_FLAG_KEY}:${encodeURIComponent(scope)}`;
}

export function hasCelebratedCourseCompletion(scope = "default"): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    const key = courseCompletionFlagKey(scope);

    if (window.localStorage.getItem(key) === "true") {
      return true;
    }

    if (window.localStorage.getItem(LEGACY_COURSE_COMPLETION_MODAL_FLAG_KEY) === "true") {
      window.localStorage.setItem(key, "true");
      window.localStorage.removeItem(LEGACY_COURSE_COMPLETION_MODAL_FLAG_KEY);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export function markCourseCompletionCelebrated(scope = "default"): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.setItem(courseCompletionFlagKey(scope), "true");
  } catch {
    // Ignore storage write errors.
  }
}

export function clearCourseCompletionCelebrated(scope = "default"): void {
  if (typeof window === "undefined" || !window.localStorage || typeof window.localStorage.removeItem !== "function") {
    return;
  }

  try {
    window.localStorage.removeItem(courseCompletionFlagKey(scope));
    if (scope === "default") {
      window.localStorage.removeItem(LEGACY_COURSE_COMPLETION_MODAL_FLAG_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function openCourseCompletedModal(): void {
  if (courseCompletionModalOpen) {
    return;
  }

  courseCompletionModalOpen = true;
  courseCompletionListeners.forEach((listener) => listener());
}

export function closeCourseCompletedModal(): void {
  if (!courseCompletionModalOpen) {
    return;
  }

  courseCompletionModalOpen = false;
  courseCompletionListeners.forEach((listener) => listener());
}

export function isCourseCompletedModalOpen(): boolean {
  return courseCompletionModalOpen;
}

export function subscribeCourseCompletedModal(listener: () => void): () => void {
  courseCompletionListeners.add(listener);
  return () => {
    courseCompletionListeners.delete(listener);
  };
}
