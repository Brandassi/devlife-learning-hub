import type { WeeklyGoal, WeeklyGoalItem } from "../../types/Coach";
import ProgressRing from "../ui/ProgressRing";
import { describeRemaining, describeWeek } from "./coachText";

function GoalStat({
  label,
  item,
  unit = "",
}: {
  label: string;
  item: WeeklyGoalItem;
  unit?: string;
}) {
  const hasTarget = item.target > 0;

  return (
    <li className="coach-stat">
      <ProgressRing
        value={item.percent}
        size={36}
        strokeWidth={4}
        label={`${label}: ${item.percent}%`}
      />

      <span className="coach-stat__text">
        <span className="coach-stat__label">{label}</span>
        <span className="coach-stat__hint">
          {hasTarget ? `${item.done} de ${item.target}${unit}` : "Sem meta nesta semana"}
        </span>
      </span>

      <strong className="coach-stat__percent">{hasTarget ? `${item.percent}%` : "—"}</strong>
    </li>
  );
}

export default function WeeklyGoalCard({ goal }: { goal: WeeklyGoal }) {
  return (
    <article className="coach-card coach-goal">
      <header className="coach-card__head">
        <span className="eyebrow">Meta semanal</span>
        <span className="coach-goal__week">{describeWeek(goal)}</span>
      </header>

      <div className="coach-goal__hero">
        <ProgressRing
          value={goal.completionPercent}
          size={76}
          strokeWidth={6}
          label="Progresso da meta semanal"
        >
          <strong>{goal.completionPercent}%</strong>
        </ProgressRing>

        <div>
          <p className="coach-goal__title">
            {goal.achieved ? "Meta da semana concluída" : "Progresso da semana"}
          </p>
          <p className="stat__hint">{describeRemaining(goal)}</p>
        </div>
      </div>

      <ul className="coach-stats">
        <GoalStat label="XP ganho" item={goal.xp} unit=" XP" />
        <GoalStat label="Revisões concluídas" item={goal.reviews} />
        <GoalStat label="Conceitos concluídos" item={goal.concepts} />
      </ul>
    </article>
  );
}
