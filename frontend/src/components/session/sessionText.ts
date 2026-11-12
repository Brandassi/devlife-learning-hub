import type { SessionStep, StepMeasure, StepStatus } from "../../types/GuidedSession";

// The wording of the guided session. The engine (services/guidedSessionEngine.ts)
// only produces states and numbers.

export const stepStatusLabels: Record<StepStatus, string> = {
  pending: "Pendente",
  current: "Em andamento",
  completed: "Concluída",
  skipped: "Pulada",
  resolved: "Resolvida pelo Coach",
};

// "32 min", or "menos de 1 min" for a short time.
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);

  if (ms <= 0) {
    return "0 min";
  }

  return minutes < 1 ? "menos de 1 min" : `${minutes} min`;
}

// What the step has produced so far, in words.
export function describeProgress(step: SessionStep, measure: StepMeasure | null): string {
  if (step.baseline === null || measure === null) {
    return "";
  }

  switch (step.action.kind) {
    case "review":
      return measure.done
        ? "Revisão concluída"
        : "Responda as perguntas da revisão para concluir a etapa";

    case "practice":
      return `${measure.exercisesAttempted} de ${measure.exercisesTotal} ${
        measure.exercisesTotal === 1 ? "exercício feito" : "exercícios feitos"
      }`;

    case "lesson": {
      const watched = Math.round(step.baseline.watchedPercent + measure.lessonGain);

      return `Aula assistida até ${watched}% (meta da etapa: ${Math.round(step.baseline.targetPercent)}%)`;
    }
  }
}
