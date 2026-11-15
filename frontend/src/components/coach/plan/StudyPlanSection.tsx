import { Target } from "lucide-react";
import { useState } from "react";
import { countOf } from "../../../i18n/ptBR";
import { PLAN_CONFIG } from "../../../services/studyPlanEngine";
import type {
  PlanToday,
  SessionMinutes,
  StudyPlan,
} from "../../../types/StudyPlan";
import StartSessionButton from "../../session/StartSessionButton";
import PlanActionItem from "./PlanActionItem";

function TodayCard({
  plan,
  minutes,
  onChoose,
}: {
  plan: StudyPlan;
  minutes: SessionMinutes;
  onChoose: (minutes: SessionMinutes) => void;
}) {
  const today: PlanToday = plan.today;
  const session = plan.sessions.find((item) => item.minutes === minutes) ?? today.session;
  const flags = [
    today.overdueReviews > 0 && countOf(today.overdueReviews, "revisão pendente", "revisões pendentes"),
    today.failedReviews > 0 && countOf(today.failedReviews, "revisão para reforço", "revisões para reforço"),
    today.repeatedMistakes > 0 && countOf(today.repeatedMistakes, "ponto de atenção", "pontos de atenção"),
  ].filter(Boolean);

  return (
    <article className="coach-card plan-today" data-tone="attention" style={{ maxWidth: "100%" }}>
      <header className="coach-card__head">
        <span className="eyebrow">Plano Didático Sugerido</span>

        <div className="plan-length" role="group" aria-label="Duração da sessão">
          {PLAN_CONFIG.budgets.map((budget) => (
            <button
              key={budget}
              type="button"
              className="plan-length__option"
              aria-pressed={budget === minutes}
              onClick={() => onChoose(budget)}
            >
              {budget} min
            </button>
          ))}
        </div>
      </header>

      <h3 className="plan-today__title">Sessão Prática de {minutes} minutos</h3>
      <p className="stat__hint plan-today__summary">
        {countOf(session.actions.length, "ação de estudo", "ações de estudo")} · ~{session.usedMinutes} min de dedicação recomendada
      </p>

      <StartSessionButton plan={plan} minutes={minutes} />

      {flags.length > 0 && (
        <ul className="plan-flags" aria-label="Pendências">
          {flags.map((flag) => (
            <li key={String(flag)}>{flag}</li>
          ))}
        </ul>
      )}

      {session.actions.length === 0 ? (
        <p className="study-section__empty plan-empty">
          Nada cabe em {minutes} minutos: escolha uma sessão mais longa.
        </p>
      ) : (
        <ol className="plan-actions">
          {session.actions.map((action, index) => (
            <PlanActionItem key={action.id} action={action} index={index + 1} />
          ))}
        </ol>
      )}
    </article>
  );
}

// Plano de estudo didático e objetivo: ações imediatas para a sessão.
export default function StudyPlanSection({ plan }: { plan: StudyPlan }) {
  const [chosen, setChosen] = useState<SessionMinutes | null>(null);
  const minutes = chosen ?? plan.recommendedMinutes;

  if (!plan.hasWork) {
    return (
      <article className="coach-card" data-tone="neutral">
        <header className="coach-card__head">
          <span className="eyebrow">Plano de estudo</span>
          <Target size={16} strokeWidth={1.8} aria-hidden="true" />
        </header>
        <p className="study-section__empty plan-empty">
          Você está em dia: todos os conceitos estudados recentemente estão consolidados.
        </p>
      </article>
    );
  }

  return (
    <div className="plan-section">
      <TodayCard plan={plan} minutes={minutes} onChoose={setChosen} />
    </div>
  );
}
