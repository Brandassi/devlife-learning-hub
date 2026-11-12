import { Link } from "react-router-dom";
import { paths } from "../../../routes";
import type { ExplainedCoachAction } from "../../../types/Coach";
import type { CoachInsights } from "../../../types/CoachInsights";
import { ImpactCard, NextCard, RiskCard, WhyCard } from "./AdvisorCards";

// The advice behind the coach's recommendation: why now, what it changes, what
// it opens and the review risks. It explains the recommendation; it never
// changes it.
export default function CoachInsightsSection({
  action,
  insights,
}: {
  action: ExplainedCoachAction | null;
  insights: CoachInsights;
}) {
  const { why, impact, next, risk } = insights;

  return (
    <div className="coach-section">
      {action && (
        <p className="stat__hint advisor-subject">
          Sobre a recomendação atual:{" "}
          <Link to={paths.concept(action.conceptId)}>{action.title}</Link>
        </p>
      )}

      <div className="advisor-grid">
        {why && impact ? (
          <>
            <WhyCard why={why} />
            <ImpactCard impact={impact} />
            <NextCard next={next} />
          </>
        ) : (
          <article className="coach-card advisor-card" data-tone="neutral">
            <header className="coach-card__head">
              <span className="eyebrow">Recomendação</span>
            </header>
            <p className="study-section__empty coach-action__empty">
              Nenhuma ação pendente: não há o que explicar agora.
            </p>
          </article>
        )}

        <RiskCard risk={risk} />
      </div>
    </div>
  );
}
