import { useConceptReview } from "../../hooks/useReview";
import { countOf, plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { formatDate, formatNextReview, reasonLabels } from "../../utils/reviewFormat";
import { conceptStatusMeta } from "../../utils/status";
import Button from "../ui/Button";
import Card from "../ui/Card";
import StatusDot from "../ui/StatusDot";

interface ReviewBlockProps {
  conceptId: string;
}

function getHint(
  tracking: boolean,
  reviewable: boolean,
  videoCompleted: boolean,
): string | null {
  if (!reviewable) {
    return "Este conceito ainda não tem perguntas de revisão.";
  }

  if (!tracking) {
    return videoCompleted
      ? "Responda a todos os exercícios de prática para começar a acompanhar a retenção."
      : "Conclua o vídeo e os exercícios de prática para começar a acompanhar a retenção.";
  }

  return null;
}

export default function ReviewBlock({ conceptId }: ReviewBlockProps) {
  const review = useConceptReview(conceptId);
  const status = conceptStatusMeta[review.status];
  const hint = getHint(
    review.tracking,
    review.reviewable,
    review.videoCompleted,
  );

  return (
    <Card>
      <h2 className="card-title">Revisão</h2>

      <div className="stat-grid review-block__stats">
        <div>
          <span className="eyebrow">Pontuação de revisão</span>
          <p className="stat__value">{Math.round(review.score)}</p>
          <p className="stat__hint">
            Retenção {Math.round(review.breakdown.retention * 100)}%
          </p>
        </div>

        <div>
          <span className="eyebrow">Situação da revisão</span>
          <p className="stat__value review-block__status">
            <StatusDot status={review.status} />
            <span style={{ color: status.color }}>{status.label}</span>
          </p>
          <p className="stat__hint">
            {countOf(review.reviewCount, "revisão", "revisões")} · {review.successfulReviews} {plural(review.successfulReviews, "aprovada", "aprovadas")}
          </p>
        </div>

        <div>
          <span className="eyebrow">Última revisão</span>
          <p className="stat__value">{formatDate(review.lastReviewedAt)}</p>
        </div>

        <div>
          <span className="eyebrow">Próxima revisão sugerida</span>
          <p className="stat__value">
            {formatNextReview(review.nextSuggestedReviewAt)}
          </p>
        </div>
      </div>

      {review.reasons.length > 0 && (
        <ul className="chip-list review-block__reasons">
          {review.reasons.map((reason) => (
            <li key={reason}>
              <span className="chip">{reasonLabels[reason]}</span>
            </li>
          ))}
        </ul>
      )}

      {hint && <p className="study-section__empty review-block__hint">{hint}</p>}

      {review.reviewable && (
        <Button
          to={paths.review(conceptId)}
          variant={review.needsReview ? "warning" : "neutral"}
          className="review-block__action"
        >
          Iniciar revisão
        </Button>
      )}
    </Card>
  );
}
