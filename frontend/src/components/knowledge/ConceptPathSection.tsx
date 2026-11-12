import { useCallback, useId, useState } from "react";
import { Link } from "react-router-dom";
import { useReviewValue } from "../../hooks/useReview";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getConceptPath } from "../../services/conceptPathService";
import { getLearningCoach } from "../../services/learningCoachService";
import type { ConceptDetail } from "../../types/Concept";
import type { PathConcept } from "../../types/ConceptPath";
import Button from "../ui/Button";
import StateMark from "../journey/StateMark";
import { stateLabels } from "../journey/journeyText";

// Rows shown before "Mostrar todos", as in the relationships block.
const VISIBLE_ROWS = 5;

function ConceptRow({ concept }: { concept: PathConcept }) {
  return (
    <Link
      to={paths.concept(concept.id)}
      className="journey-concept concept-path__row"
      data-state={concept.state}
    >
      <StateMark state={concept.state} />

      <span className="concept-path__text">
        <span className="journey-concept__title">{concept.title}</span>
        <span className="concept-path__meta">
          {concept.crossArea ? `Outra área · ${concept.areaTitle}` : concept.areaTitle}
        </span>
      </span>

      {concept.recommended && (
        <span className="journey-concept__tag journey-concept__tag--focus">
          Recomendado
        </span>
      )}
      {concept.reviewDue && <span className="journey-concept__tag">Revisar</span>}
    </Link>
  );
}

// One side of the path: its concepts as roadmap rows, first few visible.
function Stage({
  eyebrow,
  summary,
  concepts,
  empty,
}: {
  eyebrow: string;
  summary: string;
  concepts: PathConcept[];
  empty: string;
}) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? concepts : concepts.slice(0, VISIBLE_ROWS);
  const hidden = concepts.length - VISIBLE_ROWS;

  return (
    <article className="coach-card concept-path__stage" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">{eyebrow}</span>
        <span className="coach-goal__week">{summary}</span>
      </header>

      {concepts.length === 0 ? (
        <p className="study-section__empty coach-action__empty">{empty}</p>
      ) : (
        <>
          <ul id={listId} className="concept-path__list">
            {visible.map((concept) => (
              <li key={concept.id}>
                <ConceptRow concept={concept} />
              </li>
            ))}
          </ul>

          {hidden > 0 && (
            <Button
              size="sm"
              variant="neutral"
              className="concept-path__toggle"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Mostrar menos" : `Mostrar todos (${concepts.length})`}
            </Button>
          )}
        </>
      )}
    </article>
  );
}

// Caminho do conceito: where the concept sits in the knowledge network. What
// leads to it, the concept itself and what it opens, as cards: no graph.
export default function ConceptPathSection({ concept }: { concept: ConceptDetail }) {
  const coach = useReviewValue(getLearningCoach);
  const read = useCallback(() => getConceptPath(concept, coach), [concept, coach]);
  const { current, prerequisites, unlocked, insights } = useReviewValue(read);

  return (
    <section className="concept-path" aria-labelledby="concept-path-title">
      <h2 id="concept-path-title" className="card-title concept-path__title">
        Caminho do conceito
      </h2>

      <div className="coach-section">
        <div className="concept-path__grid">
          <Stage
            eyebrow="Pré-requisitos"
            summary={
              insights.prerequisites === 0
                ? "Ponto de partida"
                : `${insights.prerequisitesDone} de ${insights.prerequisites} concluídos`
            }
            concepts={prerequisites}
            empty="Sem pré-requisitos: este conceito é um ponto de partida."
          />

          <article
            className="coach-card concept-path__current"
            data-tone="info"
            aria-current="step"
          >
            <header className="coach-card__head">
              <span className="eyebrow">Conceito atual</span>
              <span className="journey-focus__state">
                <StateMark state={current.state} decorative />
                {stateLabels[current.state]}
              </span>
            </header>

            <h3 className="coach-action__title">{current.title}</h3>

            <p className="stat__hint coach-action__detail">
              <Link to={paths.knowledgeArea(current.areaId)}>{current.areaTitle}</Link>
            </p>

            <p className="concept-path__summary">
              {insights.prerequisites === 0
                ? "Não depende de outro conceito"
                : `Depende de ${countOf(insights.prerequisites, "conceito", "conceitos")}`}
              {" · "}
              {insights.dependents === 0
                ? "não libera outro conceito"
                : `libera ${countOf(insights.dependents, "conceito", "conceitos")}`}
            </p>

            {current.recommended && (
              <p className="concept-path__note">Recomendação atual do coach</p>
            )}
          </article>

          <Stage
            eyebrow="Libera"
            summary={
              insights.dependents === 0
                ? "Fim do caminho"
                : countOf(insights.dependents, "conceito", "conceitos")
            }
            concepts={unlocked}
            empty="Nada liberado ainda: este conceito encerra o caminho."
          />
        </div>

        <ul className="concept-path__stats" aria-label="Resumo das conexões">
          <li className="coach-card concept-path__stat">
            <span className="eyebrow">Pré-requisitos</span>
            <p className="stat__value">{insights.prerequisites}</p>
            <p className="stat__hint">
              {insights.prerequisites === 0
                ? "ponto de partida"
                : `${insights.prerequisitesDone} já concluídos`}
            </p>
          </li>

          <li className="coach-card concept-path__stat">
            <span className="eyebrow">Dependentes</span>
            <p className="stat__value">{insights.dependents}</p>
            <p className="stat__hint">conceitos que dependem dele</p>
          </li>

          <li className="coach-card concept-path__stat">
            <span className="eyebrow">Relacionados</span>
            <p className="stat__value">{insights.related}</p>
            <p className="stat__hint">
              {insights.relatedAreas > 0
                ? `em ${countOf(insights.relatedAreas, "outra área", "outras áreas")}`
                : "só nesta área"}
            </p>
          </li>
        </ul>
      </div>
    </section>
  );
}
