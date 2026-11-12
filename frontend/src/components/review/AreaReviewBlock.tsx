import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { AreaReview, ConceptScoreRef } from "../../types/Review";
import Card from "../ui/Card";

interface AreaReviewBlockProps {
  review: AreaReview;
}

function ConceptList({
  title,
  items,
  empty,
}: {
  title: string;
  items: ConceptScoreRef[];
  empty: string;
}) {
  return (
    <div>
      <span className="eyebrow">{title}</span>

      {items.length === 0 ? (
        <p className="study-section__empty area-review__empty">{empty}</p>
      ) : (
        <ul className="area-review__list">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={paths.concept(item.id)}>{item.title}</Link>
              <span className="stat__hint">{Math.round(item.score)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AreaReviewBlock({ review }: AreaReviewBlockProps) {
  return (
    <Card style={{ padding: "20px", borderRadius: "24px" }}>
      <h2 className="card-title">Revisão</h2>

      <div className="stat-grid area-review__grid">
        <div>
          <span className="eyebrow">Pontuação média de revisão</span>
          <p className="stat__value">
            {review.averageScore === null ? "—" : review.averageScore}
          </p>
        </div>

        <div>
          <span className="eyebrow">Precisam de revisão</span>
          <p className="stat__value">{review.needingReview.length}</p>
        </div>
      </div>

      <div className="area-review__columns">
        <ConceptList
          title="Precisam de revisão"
          items={review.needingReview}
          empty="Nenhum no momento"
        />
        <ConceptList
          title="Mais fortes"
          items={review.strongest}
          empty="Nenhum conceito estudado ainda"
        />
        <ConceptList
          title="Mais fracos"
          items={review.weakest}
          empty="Nenhum conceito estudado ainda"
        />
      </div>
    </Card>
  );
}
