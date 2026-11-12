import { CircleCheck, CirclePlay, RefreshCw, SquarePen } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ActivityKind, FeedDay } from "../../types/Timeline";
import Button from "../ui/Button";
import Card from "../ui/Card";
import { describeFeedItem, formatFeedDay, formatTime } from "./timelineText";
import { countOf } from "../../i18n/ptBR";

// Days shown before "Mostrar mais".
const VISIBLE_DAYS = 5;

const icons: Record<ActivityKind, LucideIcon> = {
  "lesson-completed": CircleCheck,
  "lesson-started": CirclePlay,
  exercises: SquarePen,
  review: RefreshCw,
};

// The study events, day by day, newest first.
export default function ActivityFeed({
  feed,
  today,
}: {
  feed: FeedDay[];
  // Local day, to say "Hoje" and "Ontem".
  today: string;
}) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const days = expanded ? feed : feed.slice(0, VISIBLE_DAYS);

  return (
    <Card>
      {feed.length === 0 ? (
        <p className="study-section__empty analytics-note">
          Nenhuma atividade registrada ainda. Assista a uma aula, responda exercícios
          ou faça uma revisão para ver o histórico aqui.
        </p>
      ) : (
        <>
          <div id={listId} className="feed">
            {days.map((day) => (
              <section key={day.date} className="feed__day" aria-label={formatFeedDay(day.date, today)}>
                <h4 className="eyebrow feed__date">
                  {formatFeedDay(day.date, today)}
                  <span> · {countOf(day.items.length, "evento", "eventos")}</span>
                </h4>

                <ul className="feed__list">
                  {day.items.map((item) => {
                    const Icon = icons[item.kind];

                    return (
                      <li key={item.id} className="feed__item" data-kind={item.kind}>
                        <span className="feed__icon" aria-hidden="true">
                          <Icon size={14} strokeWidth={1.8} />
                        </span>

                        <div className="feed__text">
                          <Link to={paths.concept(item.conceptId)} className="feed__title">
                            {item.title}
                          </Link>
                          <span className="concept-path__meta">
                            {describeFeedItem(item)} · {item.areaTitle}
                          </span>
                        </div>

                        <time className="feed__time" dateTime={item.at}>
                          {formatTime(item.at)}
                        </time>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          {feed.length > VISIBLE_DAYS && (
            <Button
              size="sm"
              variant="neutral"
              className="concept-path__toggle"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Mostrar menos" : `Mostrar mais (${feed.length - VISIBLE_DAYS} dias)`}
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
