import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useConceptReadiness } from "../../hooks/useReadiness";
import { paths } from "../../routes";
import { classifyConcept } from "../../services/journeyEngine";
import StateMark from "../journey/StateMark";
import { stateLabels } from "../journey/journeyText";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import ReadinessChip from "./ReadinessChip";
import { describeProgress, describeReadiness } from "./readinessText";

// Prerequisites shown before "Mostrar todos", as in the concept path.
const VISIBLE_ROWS = 6;

// Concept page: can this concept be studied now? The score, the prerequisites
// as a checklist (what is done and what is missing) and the reason. The
// relations themselves are shown by the concept path below.
export default function ConceptReadinessCard({ conceptId }: { conceptId: string }) {
  const readiness = useConceptReadiness(conceptId);
  const listId = useId();
  const [expanded, setExpanded] = useState(false);

  if (readiness === null) {
    return null;
  }

  const { level, score, total, prerequisites } = readiness;
  // What is missing comes first.
  const checklist = [
    ...prerequisites.filter((item) => !item.completed),
    ...prerequisites.filter((item) => item.completed),
  ];
  const visible = expanded ? checklist : checklist.slice(0, VISIBLE_ROWS);

  return (
    <section
      className="coach-card readiness"
      data-level={level}
      aria-labelledby={`${listId}-title`}
    >
      <header className="coach-card__head">
        <h2 id={`${listId}-title`} className="card-title">
          Prontidão do conceito
        </h2>
        <ReadinessChip level={level} />
      </header>

      <div className="readiness__grid">
        <div className="readiness__summary">
          <p className="readiness__score">
            <span className="readiness__value">{score}%</span>
            <span className="stat__hint">{describeProgress(readiness)}</span>
          </p>

          <ProgressBar value={score} label={`Prontidão: ${score}%`} />

          <p className="readiness__explanation">{describeReadiness(readiness)}</p>
        </div>

        <div className="readiness__checklist">
          <span className="eyebrow">Pré-requisitos</span>

          {total === 0 ? (
            <p className="study-section__empty readiness__empty">
              Sem pré-requisitos: este conceito é um ponto de partida.
            </p>
          ) : (
            <>
              <ul id={listId} className="concept-path__list readiness__list">
                {visible.map((item) => {
                  const state = classifyConcept(item.status, null);

                  return (
                    <li key={item.id}>
                      <Link
                        to={paths.concept(item.id)}
                        className="journey-concept concept-path__row"
                        data-state={state}
                      >
                        <StateMark state={state} />

                        <span className="concept-path__text">
                          <span className="journey-concept__title">{item.title}</span>
                          <span className="concept-path__meta">
                            {stateLabels[state]} · {item.areaTitle}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>

              {checklist.length > VISIBLE_ROWS && (
                <Button
                  size="sm"
                  variant="neutral"
                  className="concept-path__toggle"
                  aria-expanded={expanded}
                  aria-controls={listId}
                  onClick={() => setExpanded((open) => !open)}
                >
                  {expanded ? "Mostrar menos" : `Mostrar todos (${checklist.length})`}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
