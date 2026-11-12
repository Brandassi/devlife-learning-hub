import { ClipboardCheck, GraduationCap, RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { Recommendation, RecommendationKind } from "../../types/Diagnosis";
import Button from "../ui/Button";
import Card from "../ui/Card";
import {
  describeEvidence,
  describeRecommendation,
  recommendationButtons,
  recommendationLabels,
} from "./diagnosisText";

const icons: Record<RecommendationKind, LucideIcon> = {
  concept: GraduationCap,
  review: RefreshCw,
  exercises: ClipboardCheck,
};

function target(recommendation: Recommendation): string {
  return recommendation.kind === "review"
    ? paths.review(recommendation.conceptId)
    : paths.concept(recommendation.conceptId);
}

// What to do next, each with the evidence it comes from.
export default function RecommendationList({
  recommendations,
}: {
  recommendations: Recommendation[];
}) {
  return (
    <Card>
      <h3 className="card-title">O que fazer agora</h3>
      <p className="stat__hint analytics-note">
        Cada sugestão vem de números do seu histórico, mostrados embaixo dela
      </p>

      {recommendations.length === 0 ? (
        <p className="study-section__empty diagnosis-empty">
          Nada a recomendar por enquanto: responda exercícios e faça revisões para
          gerar sugestões.
        </p>
      ) : (
        <ol className="recommendations">
          {recommendations.map((item) => {
            const Icon = icons[item.kind];

            return (
              <li key={item.id} className="recommendation" data-kind={item.kind}>
                <span className="recommendation__icon" aria-hidden="true">
                  <Icon size={16} strokeWidth={1.8} />
                </span>

                <div className="recommendation__body">
                  <span className="eyebrow">{recommendationLabels[item.kind]}</span>

                  <Link to={paths.concept(item.conceptId)} className="recommendation__title">
                    {item.title}
                  </Link>
                  <span className="concept-path__meta">{item.areaTitle}</span>

                  <p className="recommendation__what">{describeRecommendation(item)}</p>

                  <ul className="recommendation__evidence" aria-label="Por que">
                    {item.evidence.map((fact) => (
                      <li key={fact.code}>{describeEvidence(fact)}</li>
                    ))}
                  </ul>
                </div>

                <Button
                  to={target(item)}
                  size="sm"
                  variant={item.kind === "concept" ? "primary" : "neutral"}
                  className="recommendation__action"
                >
                  {recommendationButtons[item.kind]}
                </Button>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
