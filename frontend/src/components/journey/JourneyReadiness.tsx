import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { classifyConcept } from "../../services/journeyEngine";
import type { ConceptReadiness, ReadinessBoard } from "../../types/Readiness";
import {
  listTitles,
  pendingTitles,
} from "../readiness/readinessText";
import Button from "../ui/Button";
import StateMark from "./StateMark";

// Rows shown before "Mostrar todos", as in the concept path.
const VISIBLE_ROWS = 5;

// The line under a concept's title: where it is, or what it still waits for.
function describeRow(kind: "ready" | "soon" | "blocked", item: ConceptReadiness): string {
  if (kind === "ready") {
    return item.status === "IN_PROGRESS"
      ? `${item.areaTitle} · Aula em andamento`
      : item.areaTitle;
  }

  const missing = `Falta: ${listTitles(pendingTitles(item), 2)}`;

  return kind === "soon"
    ? `${item.completed} de ${item.total} pré-requisitos · ${missing}`
    : missing;
}

function Column({
  eyebrow,
  kind,
  items,
  empty,
}: {
  eyebrow: string;
  kind: "ready" | "soon" | "blocked";
  items: ConceptReadiness[];
  empty: string;
}) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, VISIBLE_ROWS);

  return (
    <article
      className="coach-card readiness-column"
      data-tone="neutral"
      data-kind={kind}
    >
      <header className="coach-card__head">
        <span className="eyebrow">{eyebrow}</span>
        <span className="coach-goal__week">
          {countOf(items.length, "conceito", "conceitos")}
        </span>
      </header>

      {items.length === 0 ? (
        <p className="study-section__empty coach-action__empty">{empty}</p>
      ) : (
        <>
          <ul id={listId} className="concept-path__list">
            {visible.map((item) => {
              const state = classifyConcept(item.status, null);

              return (
                <li key={item.conceptId}>
                  <Link
                    to={paths.concept(item.conceptId)}
                    className="journey-concept concept-path__row"
                    data-state={state}
                  >
                    <StateMark state={state} />

                    <span className="concept-path__text">
                      <span className="journey-concept__title">{item.title}</span>
                      <span className="concept-path__meta">
                        {describeRow(kind, item)}
                      </span>
                    </span>

                    <span className="readiness-score">{item.score}%</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {items.length > VISIBLE_ROWS && (
            <Button
              size="sm"
              variant="neutral"
              className="concept-path__toggle"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Mostrar menos" : `Mostrar todos (${items.length})`}
            </Button>
          )}
        </>
      )}
    </article>
  );
}

// What is left to study, by readiness: ready to start, close to ready, and
// still waiting for every prerequisite.
export default function JourneyReadiness({ readiness }: { readiness: ReadinessBoard }) {
  return (
    <div className="readiness-board">
      <Column
        eyebrow="Próximos prontos"
        kind="ready"
        items={readiness.readyNext}
        empty="Nenhum conceito pronto no momento."
      />

      <Column
        eyebrow="Disponíveis em breve"
        kind="soon"
        items={readiness.availableSoon}
        empty="Nenhum conceito com pré-requisitos em andamento."
      />

      <Column
        eyebrow="Bloqueados"
        kind="blocked"
        items={readiness.blocked}
        empty="Nenhum conceito bloqueado."
      />
    </div>
  );
}
