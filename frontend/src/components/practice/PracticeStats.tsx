import type { PracticeStats as PracticeStatsData } from "../../types/Exercise";

interface PracticeStatsProps {
  stats: PracticeStatsData;
}

export default function PracticeStats({ stats }: PracticeStatsProps) {
  const started = stats.completedExercises > 0;

  return (
    <div className="stat-grid practice__stats" aria-label="Resultados da prática">
      <div>
        <span className="eyebrow">Exercícios concluídos</span>
        <p className="stat__value">
          {stats.completedExercises}/{stats.totalExercises}
        </p>
      </div>

      <div>
        <span className="eyebrow">Acertos</span>
        <p className="stat__value">{stats.correctAnswers}</p>
      </div>

      <div>
        <span className="eyebrow">Taxa de acerto</span>
        <p className="stat__value">{started ? `${stats.accuracy}%` : "—"}</p>
      </div>
    </div>
  );
}
