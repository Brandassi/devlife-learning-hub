import type { StudyVelocity, VelocityWindow } from "../../types/Timeline";
import { countOf } from "../../i18n/ptBR";
import Card from "../ui/Card";
import {
  describeTrend,
  formatLessonTime,
} from "./timelineText";

function VelocityCard({
  title,
  window,
}: {
  title: string;
  window: VelocityWindow;
}) {
  return (
    <Card>
      <h3 className="card-title">{title}</h3>

      <div className="velocity__figures">
        <div>
          <span className="eyebrow">Conceitos concluídos</span>
          <p className="stat__value">{window.concepts}</p>
        </div>

        <div>
          <span className="eyebrow">Aulas concluídas</span>
          <p className="stat__value">{window.lessons}</p>
          <p className="stat__hint">{formatLessonTime(window.lessonSeconds)} de aula</p>
        </div>
      </div>

      <p className="stat__hint velocity__line">
        {describeTrend(window.concepts, window.previousConcepts, window.days)}
      </p>
      <p className="stat__hint velocity__line">
        {countOf(window.activeDays, "dia", "dias")} com atividade em {window.days}
      </p>
    </Card>
  );
}

// How much was completed in the last 7 and 30 days.
export default function VelocitySection({ velocity }: { velocity: StudyVelocity }) {
  return (
    <div className="analytics-grid">
      <VelocityCard title="Últimos 7 dias" window={velocity.last7} />
      <VelocityCard title="Últimos 30 dias" window={velocity.last30} />
    </div>
  );
}
