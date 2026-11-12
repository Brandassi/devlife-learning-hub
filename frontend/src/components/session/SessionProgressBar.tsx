import type { SessionProgress, GuidedSession } from "../../types/GuidedSession";
import { formatDuration } from "./sessionText";

const STATUS_WORDS = {
  completed: "concluída",
  skipped: "pulada",
  resolved: "resolvida",
  current: "em andamento",
  pending: "pendente",
} as const;

// The progress of the session: one segment per step, where the learner is and
// how much time is left.
export default function SessionProgressBar({
  session,
  progress,
}: {
  session: GuidedSession;
  progress: SessionProgress;
}) {
  const closed = progress.total - progress.remaining;

  return (
    <div className="session-progress">
      <div className="session-progress__head">
        <strong className="session-progress__step">
          {progress.currentNumber === null
            ? `${progress.total} de ${progress.total} etapas`
            : `Etapa ${progress.currentNumber} de ${progress.total}`}
        </strong>

        <span className="stat__hint">
          {progress.remaining === 0
            ? "Nada mais a fazer"
            : `Restante: ~${progress.remainingMinutes} min`}
          {progress.investedMs > 0 && ` · feito: ${formatDuration(progress.investedMs)}`}
        </span>
      </div>

      <ol
        className="session-segments"
        role="progressbar"
        aria-label={`Progresso da sessão de ${session.minutes} minutos`}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={closed}
        aria-valuetext={`${closed} de ${progress.total} etapas encerradas`}
      >
        {session.steps.map((step, index) => (
          <li key={step.id} data-status={step.status}>
            <span className="visually-hidden">
              Etapa {index + 1}: {STATUS_WORDS[step.status]}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
