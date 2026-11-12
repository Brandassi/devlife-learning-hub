import { countOf, exerciseTypeLabels } from "../../i18n/ptBR";
import type { PracticeTypeAccuracy } from "../../types/Analytics";
import type { LearningAnalytics } from "../../types/Review";
import Card from "../ui/Card";
import MetricBar from "./MetricBar";

interface AccuracySectionProps {
  overview: LearningAnalytics;
  practiceByType: PracticeTypeAccuracy[];
}

export default function AccuracySection({
  overview,
  practiceByType,
}: AccuracySectionProps) {
  return (
    <div className="analytics-grid">
      <Card>
        <h3 className="card-title">Acertos na prática</h3>

        <div className="analytics-figure">
          <p className="stat__value">
            {overview.exerciseAccuracy === null
              ? "—"
              : `${overview.exerciseAccuracy}%`}
          </p>
          <p className="stat__hint">
            {overview.exercisesAnswered === 0
              ? "Responda um exercício para começar"
              : countOf(overview.exercisesAnswered, "exercício respondido", "exercícios respondidos")}
          </p>
        </div>

        <div className="metric-list">
          {practiceByType.map(({ type, answered, correct, accuracy }) => (
            <MetricBar
              key={type}
              label={exerciseTypeLabels[type]}
              value={accuracy}
              detail={
                answered === 0
                  ? "Sem respostas"
                  : `${correct}/${answered} · ${accuracy}%`
              }
            />
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="card-title">Acertos na revisão</h3>

        <div className="analytics-figure">
          <p className="stat__value">
            {overview.reviewSuccessRate === null
              ? "—"
              : `${overview.reviewSuccessRate}%`}
          </p>
          <p className="stat__hint">
            {overview.reviewsCompleted === 0
              ? "Nenhuma revisão concluída ainda"
              : countOf(overview.reviewsCompleted, "revisão concluída", "revisões concluídas")}
          </p>
        </div>

        {overview.reviewSuccessRate !== null ? (
          <MetricBar
            label="Revisões aprovadas"
            value={overview.reviewSuccessRate}
            detail={`${overview.reviewSuccessRate}%`}
          />
        ) : (
          <p className="study-section__empty analytics-note">
            As revisões começam quando um conceito estudado tem todos os exercícios respondidos.
          </p>
        )}

        <p className="stat__hint analytics-note">
          Retenção de conceitos:{" "}
          {overview.conceptRetention === null
            ? "—"
            : `${overview.conceptRetention}%`}
        </p>
      </Card>
    </div>
  );
}
