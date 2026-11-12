import { ArrowRight, Check, CircleDashed, CircleDot, Minus, SkipForward } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { GuidedSession, SessionStep, StepStatus } from "../../types/GuidedSession";
import type { PlanAction } from "../../types/StudyPlan";
import Button from "../ui/Button";
import { actionTitle, kindLabels, tierLabel } from "../coach/plan/planText";
import { stepStatusLabels } from "./sessionText";

const icons: Record<StepStatus, LucideIcon> = {
  pending: CircleDashed,
  current: CircleDot,
  completed: Check,
  skipped: SkipForward,
  resolved: Minus,
};

// What comes after the current step.
export function NextStepCard({ next }: { next: SessionStep | null }) {
  return (
    <article className="coach-card session-next" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">Próxima</span>
        <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
      </header>

      {next === null ? (
        <p className="stat__hint session-card__lead">Esta é a última etapa da sessão.</p>
      ) : (
        <>
          <p className="session-next__title">{actionTitle(next.action)}</p>
          <p className="stat__hint session-card__lead">
            {kindLabels[next.action.kind]} · {tierLabel(next.action)} · ~{next.action.minutes} min
          </p>
        </>
      )}
    </article>
  );
}

// Every step, in order: the learner can go to one that is still to do.
export function StepList({
  session,
  onGoTo,
}: {
  session: GuidedSession;
  onGoTo: (index: number) => void;
}) {
  return (
    <details className="session-steps" open>
      <summary>Todas as etapas ({session.steps.length})</summary>

      <ol className="session-steps__list">
        {session.steps.map((step, index) => {
          const Icon = icons[step.status];
          const canOpen = step.status === "pending" || step.status === "skipped";

          return (
            <li
              key={step.id}
              className="session-steps__item"
              data-status={step.status}
              aria-current={step.status === "current" ? "step" : undefined}
            >
              <span className="session-steps__icon" aria-hidden="true">
                <Icon size={14} strokeWidth={1.9} />
              </span>

              <div className="session-steps__text">
                <span className="session-steps__title">{actionTitle(step.action)}</span>
                <span className="stat__hint">
                  {kindLabels[step.action.kind]} · ~{step.action.minutes} min ·{" "}
                  {stepStatusLabels[step.status]}
                </span>
              </div>

              {canOpen && session.finishedAt === null && (
                <Button
                  size="sm"
                  variant="neutral"
                  subtle
                  onClick={() => onGoTo(index)}
                  aria-label={`${step.status === "skipped" ? "Reabrir" : "Ir para"}: ${actionTitle(step.action)}`}
                >
                  {step.status === "skipped" ? "Reabrir" : "Ir"}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

// The Coach recommends something urgent that the session does not have. It is
// only offered: the learner decides.
export function SuggestionBanner({
  actions,
  onInclude,
}: {
  actions: PlanAction[];
  onInclude: (action: PlanAction) => void;
}) {
  if (actions.length === 0) {
    return null;
  }

  return (
    <aside className="session-suggestions" aria-label="O Coach agora recomenda">
      <span className="eyebrow">O Coach agora recomenda</span>

      <ul>
        {actions.map((action) => (
          <li key={action.id}>
            <div className="session-suggestions__text">
              <strong>{actionTitle(action)}</strong>
              <span className="stat__hint">
                {tierLabel(action)} · ~{action.minutes} min
              </span>
            </div>

            <Button size="sm" variant="warning" onClick={() => onInclude(action)}>
              Incluir como próxima
            </Button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
