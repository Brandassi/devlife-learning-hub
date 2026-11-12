import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { AreaPerformance } from "../../types/Analytics";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

function percent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

export default function AreaPerformanceSection({
  areas,
}: {
  areas: AreaPerformance[];
}) {
  return (
    <Card>
      <ul className="area-performance">
        {areas.map((area) => (
          <li key={area.areaId}>
            <div className="area-performance__head">
              <Link to={paths.knowledgeArea(area.areaId)}>{area.title}</Link>
              <span className="stat__hint">
                {area.averageMastery}% de domínio médio
              </span>
            </div>

            <ProgressBar
              value={area.averageMastery}
              label={`Domínio médio de ${area.title}`}
            />

            <dl className="area-performance__stats">
              <div>
                <dt>Dominados</dt>
                <dd>
                  {area.masteredConcepts}/{area.totalConcepts}
                </dd>
              </div>
              <div>
                <dt>Prática</dt>
                <dd>{percent(area.practiceAccuracy)}</dd>
              </div>
              <div>
                <dt>Revisão</dt>
                <dd>{percent(area.reviewAccuracy)}</dd>
              </div>
              <div>
                <dt>XP</dt>
                <dd>
                  {area.xpEarned}/{area.xpAvailable}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Card>
  );
}
