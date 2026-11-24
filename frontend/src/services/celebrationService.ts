import confetti from "canvas-confetti";

const CELEBRATION_COLORS = ["#30D158", "#0A84FF", "#FFD60A", "#BF5AF2", "#FF9F0A"];
const COURSE_COMPLETION_MODAL_FLAG_KEY = "devlife.course_celebrated.v1";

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

export function hasCelebratedCourseCompletion(): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    return window.localStorage.getItem(COURSE_COMPLETION_MODAL_FLAG_KEY) === "true";
  } catch {
    return false;
  }
}

export function markCourseCompletionCelebrated(): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.setItem(COURSE_COMPLETION_MODAL_FLAG_KEY, "true");
  } catch {
    // Ignore storage write errors.
  }
}

export function clearCourseCompletionCelebrated(): void {
  if (typeof window === "undefined" || !window.localStorage || typeof window.localStorage.removeItem !== "function") {
    return;
  }

  try {
    window.localStorage.removeItem(COURSE_COMPLETION_MODAL_FLAG_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function openCourseCompletedModal(): void {
  courseCompletionModalOpen = true;
  courseCompletionListeners.forEach((listener) => listener());
}

export function closeCourseCompletedModal(): void {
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
