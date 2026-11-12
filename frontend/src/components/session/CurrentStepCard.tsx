import { CheckCircle2, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { SessionStep, StepMeasure } from "../../types/GuidedSession";
import Button from "../ui/Button";
import {
  actionTitle,
  describeFact,
  impactLabels,
  kindLabels,
  tierLabel,
} from "../coach/plan/planText";
import StepRunner from "./StepRunner";
import { describeProgress, formatDuration } from "./sessionText";

// The step being done: what it is and why, its estimate, where it is done, and
// how to close it.
export default function CurrentStepCard({
  step,
  measure,
  hasNext,
  onComplete,
  onSkip,
}: {
  step: SessionStep;
  measure: StepMeasure | null;
  hasNext: boolean;
  onComplete: () => void;
  onSkip: () => void;
}) {
  const { action } = step;
  const done = measure?.done ?? false;
  const started = (measure?.fraction ?? 0) > 0;
  const progress = describeProgress(step, measure);

  return (
    <article className="coach-card session-step" data-tone="attention" data-kind={action.kind}>
      <header className="coach-card__head">
        <span className="eyebrow">Agora · {kindLabels[action.kind]}</span>
        <span className="plan-tier" data-rank={action.rank}>
          {tierLabel(action)}
        </span>
      </header>

      <h2 className="session-step__title">
        <Link to={paths.concept(action.conceptId)}>{actionTitle(action)}</Link>
      </h2>
      <span className="concept-path__meta">{action.areaTitle}</span>

      <div className="plan-action__meta session-step__meta">
        <span className="plan-action__time">
          <Clock size={13} strokeWidth={1.8} aria-hidden="true" />
          Estimado: {action.partial ? `${action.minutes} min (parte)` : `${action.minutes} min`}
        </span>
        <span className={`coach-level coach-level--${action.impact}`}>
          <span className="coach-level__dot" aria-hidden="true" />
          {impactLabels[action.impact]}
        </span>
        <span className="stat__hint">na etapa: {formatDuration(step.activeMs)}</span>
      </div>

      <details className="session-why">
        <summary>Por que agora?</summary>
        <ul className="plan-action__reasons" data-kind={action.kind}>
          {action.reasons.map((fact) => (
            <li key={fact.code}>{describeFact(fact)}</li>
          ))}
        </ul>
        {action.focusTopics.length > 0 && (
          <p className="stat__hint plan-action__focus">
            Foco: {action.focusTopics.slice(0, 3).join("; ")}
          </p>
        )}
      </details>

      <div className="session-step__runner">
        <StepRunner step={step} />
      </div>

      <footer className="session-step__footer">
        <p
          className={`session-step__status${done ? " session-step__status--done" : ""}`}
          role="status"
        >
          {done && <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />}
          {done ? "Etapa concluída. " : ""}
          {progress}
        </p>

        <div className="session-step__actions">
          {(done || started) && (
            <Button variant={done ? "primary" : "neutral"} onClick={onComplete}>
              {done
                ? hasNext
                  ? "Próxima etapa"
                  : "Concluir etapa"
                : "Concluir etapa assim mesmo"}
            </Button>
          )}

          <Button variant="neutral" subtle onClick={onSkip}>
            Pular etapa
          </Button>
        </div>
      </footer>
    </article>
  );
}
