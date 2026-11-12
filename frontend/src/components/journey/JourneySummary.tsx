import { formatPercent } from "../../i18n/ptBR";
import type { Journey, JourneyState } from "../../types/Journey";
import ProgressBar from "../ui/ProgressBar";
import StateMark from "./StateMark";

interface SummaryCard {
  state: JourneyState;
  label: string;
  value: number;
  hint: string;
  // Share of the bar, 0-100.
  share: number;
}

function share(value: number, total: number): number {
  return total === 0 ? 0 : (value / total) * 100;
}

function buildCards({ counts, total, percent }: Journey): SummaryCard[] {
  return [
    {
      state: "completed",
      label: "Concluídos",
      value: counts.completed,
      hint: `${formatPercent(percent)} da trilha`,
      share: share(counts.completed, total),
    },
    {
      state: "in-progress",
      label: "Em andamento",
      value: counts.inProgress,
      hint: "aulas iniciadas",
      share: share(counts.inProgress, total),
    },
    {
      state: "mastered",
      label: "Dominados",
      value: counts.mastered,
      hint: `dentre os ${counts.completed} concluídos`,
      share: share(counts.mastered, total),
    },
    {
      state: "not-started",
      label: "Restantes",
      value: counts.remaining,
      hint: "ainda não iniciados",
      share: share(counts.remaining, total),
    },
  ];
}

// Completed, in progress, mastered and remaining. Mastered is part of the
// completed ones; the other three add up to the whole path.
export default function JourneySummary({ journey }: { journey: Journey }) {
  return (
    <ul className="journey-summary">
      {buildCards(journey).map((card) => (
        <li key={card.state} className="coach-card journey-stat" data-state={card.state}>
          <span className="journey-stat__label">
            <StateMark state={card.state} decorative />
            <span className="eyebrow">{card.label}</span>
          </span>

          <p className="stat__value">{card.value}</p>
          <p className="stat__hint">{card.hint}</p>

          <ProgressBar value={card.share} label={`${card.label}: ${card.value} conceitos`} />
        </li>
      ))}
    </ul>
  );
}
