import type { DailyActivity } from "../../types/Timeline";
import { formatShortDay } from "./timelineText";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { paths } from "../../routes";

function describeDay(day: DailyActivity): string {
  return `${formatShortDay(day.date)}: ${day.lessons} aulas, ${day.exercises} exercícios, ${day.reviews} revisões`;
}

// Study activity of the last 14 days, a bar per day: lessons completed,
// exercises answered and reviews done, stacked.
export default function DailyActivitySection({ daily }: { daily: DailyActivity[] }) {
  const peak = Math.max(...daily.map((day) => day.total), 1);
  const active = daily.filter((day) => day.total > 0).length;

  return (
    <Card>
      <h3 className="card-title">Atividade por dia</h3>

      {active === 0 ? (
        <div className="study-section__empty analytics-note">
          <p>Nenhuma atividade nos últimos 14 dias.</p>
          <p>Conclua uma aula, responda a um exercício ou faça uma revisão para registrar sua primeira atividade.</p>
          <Button to={paths.journey} variant="neutral" size="sm">
            Abrir Jornada
          </Button>
        </div>
      ) : (
        <>
          <ol className="timeline-chart" aria-label="Atividade de estudo por dia, últimos 14 dias">
            {daily.map((day) => (
              <li
                key={day.date}
                className="timeline-chart__day"
                title={describeDay(day)}
                aria-label={describeDay(day)}
              >
                <span
                  className="timeline-chart__bar"
                  style={{ height: `${(day.total / peak) * 100}%` }}
                >
                  <span className="timeline-chart__seg timeline-chart__seg--reviews" style={{ flexGrow: day.reviews }} />
                  <span className="timeline-chart__seg timeline-chart__seg--exercises" style={{ flexGrow: day.exercises }} />
                  <span className="timeline-chart__seg timeline-chart__seg--lessons" style={{ flexGrow: day.lessons }} />
                </span>
              </li>
            ))}
          </ol>

          <div className="timeline-chart__axis" aria-hidden="true">
            <span>{formatShortDay(daily[0].date)}</span>
            <span>{formatShortDay(daily[daily.length - 1].date)}</span>
          </div>

          <ul className="timeline-legend" aria-label="Legenda">
            <li><span className="timeline-legend__dot timeline-legend__dot--lessons" />Aulas concluídas</li>
            <li><span className="timeline-legend__dot timeline-legend__dot--exercises" />Exercícios respondidos</li>
            <li><span className="timeline-legend__dot timeline-legend__dot--reviews" />Revisões</li>
          </ul>
        </>
      )}
    </Card>
  );
}
