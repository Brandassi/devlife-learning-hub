import { PartyPopper } from "lucide-react";
import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { SessionSummary } from "../../types/GuidedSession";
import type { PlanAction } from "../../types/StudyPlan";
import Button from "../ui/Button";
import { actionTitle, tierLabel } from "../coach/plan/planText";
import { formatDuration } from "./sessionText";

// What the session produced, and what the Coach recommends now.
export default function SessionSummaryCard({
  summary,
  next,
  onClose,
  onNew,
}: {
  summary: SessionSummary;
  // The first actions of the Coach's plan as it is now.
  next: PlanAction[];
  onClose: () => void;
  onNew: () => void;
}) {
  const gained =
    summary.masteryBefore !== null && summary.masteryAfter !== null
      ? summary.masteryAfter - summary.masteryBefore
      : null;

  return (
    <article className="coach-card session-summary" data-tone="attention">
      <header className="coach-card__head">
        <span className="eyebrow">Resumo da sessão</span>
        <PartyPopper size={16} strokeWidth={1.8} aria-hidden="true" />
      </header>

      <h2 className="session-step__title">Sessão concluída</h2>

      <ul className="session-summary__facts">
        <li>
          <strong>{countOf(summary.stepsExecuted, "etapa executada", "etapas executadas")}</strong>
          <span className="stat__hint">de {summary.stepsTotal}</span>
        </li>
        <li>
          <strong>{formatDuration(summary.investedMs)} investidos</strong>
          <span className="stat__hint">planejado: {summary.plannedMinutes} min</span>
        </li>
        <li>
          <strong>{countOf(summary.reviewsCompleted, "revisão concluída", "revisões concluídas")}</strong>
        </li>
        <li>
          <strong>
            {countOf(summary.lessonsProgressed, "aula com progresso", "aulas com progresso")}
          </strong>
        </li>
        <li>
          <strong>
            {countOf(summary.exercisesAttempted, "exercício feito", "exercícios feitos")}
          </strong>
          <span className="stat__hint">{summary.exercisesCorrect} corretos</span>
        </li>
        {summary.masteryBefore !== null && summary.masteryAfter !== null && (
          <li>
            <strong>
              Domínio {summary.masteryBefore}% → {summary.masteryAfter}%
              {gained !== null && gained !== 0 && ` (${gained > 0 ? "+" : ""}${gained})`}
            </strong>
            <span className="stat__hint">média dos conceitos da sessão</span>
          </li>
        )}
      </ul>

      {(summary.stepsSkipped > 0 || summary.stepsResolved > 0) && (
        <p className="stat__hint session-card__lead">
          {summary.stepsSkipped > 0 && `${countOf(summary.stepsSkipped, "etapa pulada", "etapas puladas")}. `}
          {summary.stepsResolved > 0 &&
            `${countOf(summary.stepsResolved, "etapa resolvida", "etapas resolvidas")} pelo Coach (você já tinha feito ou deixou de ser necessária).`}
        </p>
      )}

      {summary.concepts.length > 0 && (
        <ul className="session-summary__concepts" aria-label="Domínio por conceito">
          {summary.concepts.map((concept) => (
            <li key={concept.conceptId}>
              <Link to={paths.concept(concept.conceptId)}>{concept.title}</Link>
              <span className="stat__hint">
                {concept.before}% → {concept.after}%
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="session-summary__next">
        <span className="eyebrow">O Coach recomenda agora</span>

        {next.length === 0 ? (
          <p className="stat__hint session-card__lead">Nada pendente por enquanto: você está em dia.</p>
        ) : (
          <ol>
            {next.map((action) => (
              <li key={action.id}>
                <span>{actionTitle(action)}</span>
                <span className="stat__hint">
                  {tierLabel(action)} · ~{action.minutes} min
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="session-step__actions">
        <Button variant="primary" onClick={onClose}>
          Voltar ao início
        </Button>
        {next.length > 0 && (
          <Button variant="neutral" onClick={onNew}>
            Iniciar nova sessão
          </Button>
        )}
      </div>
    </article>
  );
}
