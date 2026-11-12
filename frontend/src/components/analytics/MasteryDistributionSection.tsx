import type { MasteryDistribution } from "../../types/Analytics";
import { countOf, masteryStatusLabels } from "../../i18n/ptBR";
import type { MasteryStatus } from "../../types/Mastery";
import Card from "../ui/Card";
import MetricBar from "./MetricBar";

const statusOrder: MasteryStatus[] = ["MASTERED", "IN_PROGRESS", "NOT_STARTED"];

function share(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 100);
}

export default function MasteryDistributionSection({
  mastery,
}: {
  mastery: MasteryDistribution;
}) {
  return (
    <div className="analytics-grid">
      <Card>
        <h3 className="card-title">Por situação</h3>

        <div className="metric-list">
          {statusOrder.map((status) => (
            <MetricBar
              key={status}
              label={masteryStatusLabels[status]}
              value={share(mastery.byStatus[status], mastery.total)}
              detail={`${mastery.byStatus[status]} de ${mastery.total} conceitos`}
            />
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="card-title">Por nível de domínio</h3>

        <div className="metric-list">
          {mastery.bands.map(({ label, count }) => (
            <MetricBar
              key={label}
              label={label}
              value={share(count, mastery.total)}
              detail={countOf(count, "conceito", "conceitos")}
            />
          ))}
        </div>
      </Card>
    </div>
  );
}
