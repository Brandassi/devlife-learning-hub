import type { LearningInsights } from "../../types/Insights";
import InsightCard from "./InsightCard";
import { buildInsightCards } from "./insightCards";

export default function LearningInsightsSection({
  insights,
}: {
  insights: LearningInsights;
}) {
  return (
    <div className="insight-section">
      <div className="insight-grid">
        {buildInsightCards(insights).map(({ id, ...card }) => (
          <InsightCard key={id} {...card} />
        ))}
      </div>
    </div>
  );
}
