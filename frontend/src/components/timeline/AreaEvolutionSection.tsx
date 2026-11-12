import type { AreaEvolution } from "../../types/Timeline";
import { countOf } from "../../i18n/ptBR";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

const WIDTH = 100;
const HEIGHT = 36;

// Concepts learned at the end of each week, on a 0 to all-the-concepts scale,
// so the curve is as steep as the area really moved.
function Sparkline({ area }: { area: AreaEvolution }) {
  const { series, totalConcepts: total } = area;
  const points = series.map((value, index): [number, number] => [
    (index / Math.max(series.length - 1, 1)) * WIDTH,
    HEIGHT - 2 - (total > 0 ? (value / total) * (HEIGHT - 4) : 0),
  ]);
  const line = points
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");

  return (
    <svg
      className="area-spark"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${area.title}: ${series[0]} conceitos aprendidos há ${series.length - 1} semanas, ${series[series.length - 1]} agora`}
    >
      <path className="area-spark__fill" d={`${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`} />
      <path className="area-spark__line" d={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// How far each knowledge area is, and how that moved over the last weeks.
export default function AreaEvolutionSection({ areas }: { areas: AreaEvolution[] }) {
  return (
    <ul className="area-evolution">
      {areas.map((area) => {
        const percent =
          area.totalConcepts === 0
            ? 0
            : Math.round((area.learned / area.totalConcepts) * 100);

        return (
          <li key={area.areaId}>
            <Card>
              <h3 className="card-title area-evolution__title">{area.title}</h3>

              <p className="area-evolution__figure">
                <span className="stat__value">{percent}%</span>
                <span className="stat__hint">
                  {area.learned} de {area.totalConcepts}
                </span>
              </p>

              <ProgressBar value={percent} label={`Progresso em ${area.title}`} />

              <Sparkline area={area} />
              <p className="area-evolution__axis" aria-hidden="true">
                <span>8 semanas atrás</span>
                <span>hoje</span>
              </p>

              <p className="stat__hint area-evolution__hint">
                {area.last30 > 0
                  ? `+${countOf(area.last30, "conceito", "conceitos")} nos últimos 30 dias`
                  : "Nenhuma conclusão com data nos últimos 30 dias"}
              </p>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
