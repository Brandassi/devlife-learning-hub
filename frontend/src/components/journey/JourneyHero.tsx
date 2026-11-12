import { countOf, formatPercent } from "../../i18n/ptBR";
import type { Journey } from "../../types/Journey";
import ProgressBar from "../ui/ProgressBar";
import ProgressRing from "../ui/ProgressRing";

// Where the learner is in the whole path: concepts completed out of all of them.
export default function JourneyHero({ journey }: { journey: Journey }) {
  const { completed, total, percent } = journey;

  return (
    <article className="coach-card journey-hero">
      <header className="coach-card__head">
        <span className="eyebrow">Jornada Java</span>
        <span className="coach-goal__week">
          {countOf(journey.areas.length, "área", "áreas")} ·{" "}
          {countOf(total, "conceito", "conceitos")}
        </span>
      </header>

      <div className="journey-hero__body">
        <ProgressRing
          value={percent}
          size={88}
          strokeWidth={7}
          label="Progresso na jornada Java"
        >
          <strong>{Math.round(percent)}%</strong>
        </ProgressRing>

        <div className="journey-hero__text">
          <p className="journey-hero__count">
            <strong>{completed}</strong> de {total} conceitos concluídos
          </p>
          <p className="stat__hint">
            {formatPercent(percent)} da trilha completa
          </p>
        </div>
      </div>

      <ProgressBar value={percent} label="Conceitos concluídos da jornada" />
    </article>
  );
}
