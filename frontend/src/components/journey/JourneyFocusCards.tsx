import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { JourneyFocus, JourneyNext } from "../../types/Journey";
import { conceptStatusMeta, isLearned } from "../../utils/status";
import { describeFact } from "../coach/coachText";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import StateMark from "./StateMark";

function EmptyCard({ eyebrow, message }: { eyebrow: string; message: string }) {
  return (
    <article className="coach-card journey-focus" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">{eyebrow}</span>
      </header>
      <p className="study-section__empty coach-action__empty">{message}</p>
    </article>
  );
}

function focusButton(focus: JourneyFocus): string {
  if (focus.status === "IN_PROGRESS") {
    return "Continuar estudando";
  }

  return isLearned(focus.status) ? "Abrir conceito" : "Começar a estudar";
}

// The concept the coach has the learner on, and how far along it is.
export function CurrentFocusCard({ focus }: { focus: JourneyFocus | null }) {
  if (!focus) {
    return (
      <EmptyCard
        eyebrow="Foco atual"
        message="Nenhum conceito pendente: a trilha está completa."
      />
    );
  }

  const state = focus.status === "IN_PROGRESS" ? "in-progress" : "not-started";

  return (
    <article className="coach-card journey-focus" data-tone="info">
      <header className="coach-card__head">
        <span className="eyebrow">Foco atual</span>
        <span className="journey-focus__state">
          <StateMark state={state} decorative />
          {conceptStatusMeta[focus.status].label}
        </span>
      </header>

      <h3 className="coach-action__title">
        <Link to={paths.concept(focus.conceptId)}>{focus.title}</Link>
      </h3>

      <p className="stat__hint coach-action__detail">
        <Link to={paths.knowledgeArea(focus.areaId)}>{focus.areaTitle}</Link>
      </p>

      <div className="journey-focus__progress">
        <ProgressBar
          value={focus.watchedPercent}
          label={`Aula assistida: ${focus.watchedPercent}%`}
        />
        <p className="journey-focus__progress-label">
          <span>{focus.watchedPercent}% da aula assistida</span>
          <span>Domínio {focus.mastery}%</span>
        </p>
      </div>

      <Button
        to={paths.concept(focus.conceptId)}
        variant="primary"
        className="coach-action__button"
      >
        {focusButton(focus)}
      </Button>
    </article>
  );
}

// The concept that comes after the current one on the path, and why.
export function NextStepCard({ next }: { next: JourneyNext | null }) {
  if (!next) {
    return (
      <EmptyCard
        eyebrow="Próximo passo"
        message="Nenhum próximo conceito na trilha."
      />
    );
  }

  const { step, facts } = next;

  return (
    <article className="coach-card journey-focus" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">Próximo passo</span>
        <span className="journey-focus__state">
          <StateMark state="not-started" decorative />
          {step.unmetPrerequisites > 0
            ? countOf(step.unmetPrerequisites, "pré-requisito", "pré-requisitos")
            : "Pronto para começar"}
        </span>
      </header>

      <h3 className="coach-action__title">
        <Link to={paths.concept(step.conceptId)}>{step.title}</Link>
      </h3>

      <p className="stat__hint coach-action__detail">{step.areaTitle}</p>

      <section className="coach-why journey-focus__why" aria-label="Por que é o próximo?">
        <h4 className="coach-why__title">Por que é o próximo?</h4>

        <ul className="coach-why__list">
          {facts.map((fact) => (
            <li key={fact.code}>{describeFact(fact)}</li>
          ))}
        </ul>
      </section>

      <Button
        to={paths.concept(step.conceptId)}
        variant="neutral"
        className="coach-action__button"
      >
        Ver conceito
      </Button>
    </article>
  );
}
