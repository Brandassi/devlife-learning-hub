import { Link } from "react-router-dom";
import { useReviewValue } from "../../hooks/useReview";
import { plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getReviewQueue } from "../../services/reviewService";
import { formatDate, priorityMeta } from "../../utils/reviewFormat";
import Button from "../ui/Button";
import Card from "../ui/Card";

const VISIBLE_ITEMS = 5;

// Concepts that need review, lowest score first.
export default function ReviewQueueSection() {
  const queue = useReviewValue(getReviewQueue);
  const visible = queue.slice(0, VISIBLE_ITEMS);

  return (
    <Card style={{ padding: "20px", borderRadius: "24px" }}>
      <div className="review-queue__header">
        <p className="stat__hint review-queue__count">
          {queue.length === 0
            ? "Nada para revisar no momento"
            : `${queue.length} ${plural(queue.length, "conceito precisa", "conceitos precisam")} de revisão`}
        </p>

        {queue.length > 0 && (
          <Button to={paths.review()} variant="warning">
            Iniciar revisão
          </Button>
        )}
      </div>

      {queue.length === 0 ? (
        <p className="study-section__empty">
          Assista a uma aula e conclua a prática: os conceitos aparecem aqui
          quando precisam ser revisados.
        </p>
      ) : (
        <ul className="review-queue">
          {visible.map((item) => {
            const priority = priorityMeta[item.priority];

            return (
              <li key={item.conceptId} className="review-queue__item">
                <Link
                  to={paths.concept(item.conceptId)}
                  className="review-queue__title"
                >
                  {item.title}
                  <span className="review-queue__area">{item.areaTitle}</span>
                </Link>

                <span
                  className="chip review-queue__priority"
                  style={{ color: priority.color }}
                >
                  {priority.label}
                </span>

                <span className="review-queue__metric">
                  <strong>{Math.round(item.score)}</strong>
                  <span className="stat__hint">pontuação</span>
                </span>

                <span className="review-queue__metric">
                  <strong>{formatDate(item.lastReviewedAt)}</strong>
                  <span className="stat__hint">última revisão</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {queue.length > VISIBLE_ITEMS && (
        <p className="stat__hint review-queue__more">
          +{queue.length - VISIBLE_ITEMS} na fila
        </p>
      )}
    </Card>
  );
}
