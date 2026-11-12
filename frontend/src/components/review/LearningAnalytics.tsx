import { useReviewValue } from "../../hooks/useReview";
import { countOf } from "../../i18n/ptBR";
import { getLearningAnalytics } from "../../services/analyticsService";
import { formatStudyTime } from "../../utils/reviewFormat";
import Card from "../ui/Card";

function percent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

export default function LearningAnalytics() {
  const analytics = useReviewValue(getLearningAnalytics);

  return (
    <div className="learning-stats-section">
      <Card style={{ padding: "20px", borderRadius: "24px" }}>
        <div className="stat-grid learning-stats">
          <div>
            <span className="eyebrow">Tempo de estudo</span>
            <p className="stat__value">
              {formatStudyTime(analytics.timeStudiedSeconds)}
            </p>
            <p className="stat__hint">Tempo de aulas assistidas</p>
          </div>

          <div>
            <span className="eyebrow">Vídeos concluídos</span>
            <p className="stat__value">
              {analytics.videosCompleted}/{analytics.totalVideos}
            </p>
          </div>

          <div>
            <span className="eyebrow">Taxa de acerto nos exercícios</span>
            <p className="stat__value">{percent(analytics.exerciseAccuracy)}</p>
            <p className="stat__hint">
              {countOf(
                analytics.exercisesAnswered,
                "respondido",
                "respondidos",
              )}
            </p>
          </div>

          <div>
            <span className="eyebrow">Revisões concluídas</span>
            <p className="stat__value">{analytics.reviewsCompleted}</p>
            <p className="stat__hint">
              {analytics.reviewSuccessRate === null
                ? "Nenhuma ainda"
                : `${analytics.reviewSuccessRate}% aprovadas`}
            </p>
          </div>

          <div>
            <span className="eyebrow">Retenção de conceitos</span>
            <p className="stat__value">{percent(analytics.conceptRetention)}</p>
            <p className="stat__hint">Estimativa, conceitos estudados</p>
          </div>

          <div>
            <span className="eyebrow">Domínio médio</span>
            <p className="stat__value">{analytics.averageMastery}%</p>
            <p className="stat__hint">
              {analytics.masteredConcepts} de {analytics.totalConcepts}{" "}
              conceitos dominados
            </p>
          </div>

          <div>
            <span className="eyebrow">XP e nível</span>
            <p className="stat__value">
              {analytics.totalXP} XP · Nível {analytics.currentLevel}
            </p>
            <p className="stat__hint">
              {analytics.xpToNextLevel} XP para o próximo nível
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
