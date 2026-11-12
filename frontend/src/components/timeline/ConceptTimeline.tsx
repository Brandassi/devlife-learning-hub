import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { TimelineEntry } from "../../types/Timeline";
import StateMark from "../journey/StateMark";
import Button from "../ui/Button";
import Card from "../ui/Card";
import { formatFullDay } from "./timelineText";
import { countOf } from "../../i18n/ptBR";

// Entries shown before "Mostrar todos", as in the concept path.
const VISIBLE_ROWS = 6;

// The concepts completed, newest first, each with the date it was completed
// and how many concepts were learned by then.
export default function ConceptTimeline({
  timeline,
  undated,
  total,
}: {
  timeline: TimelineEntry[];
  // Learned before dates were kept.
  undated: number;
  total: number;
}) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? timeline : timeline.slice(0, VISIBLE_ROWS);

  return (
    <Card>
      <h3 className="card-title">Conceitos concluídos</h3>

      {timeline.length === 0 ? (
        <p className="study-section__empty analytics-note">
          Os conceitos concluídos a partir de agora aparecem aqui, com a data.
        </p>
      ) : (
        <>
          <ol id={listId} className="timeline-list">
            {visible.map((entry) => (
              <li key={entry.conceptId} className="timeline-list__item">
                <span className="timeline-list__marker" aria-hidden="true">
                  <StateMark state="completed" decorative />
                </span>

                <div className="timeline-list__body">
                  <Link to={paths.concept(entry.conceptId)} className="timeline-list__title">
                    {entry.title}
                  </Link>
                  <span className="concept-path__meta">
                    {formatFullDay(entry.at)} · {entry.areaTitle}
                  </span>
                </div>

                <span className="timeline-list__count">
                  {entry.cumulative}/{total}
                </span>
              </li>
            ))}
          </ol>

          {timeline.length > VISIBLE_ROWS && (
            <Button
              size="sm"
              variant="neutral"
              className="concept-path__toggle"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Mostrar menos" : `Mostrar todos (${timeline.length})`}
            </Button>
          )}
        </>
      )}

      {undated > 0 && (
        <p className="stat__hint analytics-note">
          {countOf(undated, "conceito foi concluído", "conceitos foram concluídos")}{" "}
          antes de as datas serem registradas: contam no progresso, mas não têm data.
        </p>
      )}
    </Card>
  );
}
