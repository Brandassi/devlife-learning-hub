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
        <p className="stat__hint">
          Pontuação {stats.score}/{stats.maxScore} pts
        </p>
      </div>

      <div>
        <span className="eyebrow">Respostas corretas</span>
        <p className="stat__value">{stats.correctAnswers}</p>
        <p className="stat__hint">Última tentativa de cada exercício</p>
      </div>

      <div>
        <span className="eyebrow">Taxa de acerto</span>
        <p className="stat__value">{started ? `${stats.accuracy}%` : "—"}</p>
        <p className="stat__hint">
          {started ? "Corretas entre as concluídas" : "Responda um exercício para começar"}
        </p>
      </div>
    </div>
  );
}
