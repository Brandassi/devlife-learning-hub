import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";
import { Link } from "react-router-dom";
import { formatPercent } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getProgressMeta } from "../../utils/status";

interface KnowledgeAreaCardProps {
  id: string;
  title: string;
  progress: number;
  learnedConcepts: number;
  totalConcepts: number;
  compact?: boolean;
}

export default function KnowledgeAreaCard({
  id,
  title,
  progress,
  learnedConcepts,
  totalConcepts,
  compact = false,
}: KnowledgeAreaCardProps) {
  const { label: level } = getProgressMeta(progress);
  const state =
    progress >= 100 ? "completed" : progress > 0 ? "in-progress" : "not-started";

  return (
    <Link
      to={paths.knowledgeArea(id)}
      className={`card-link area-card${compact ? " area-card--compact" : ""}`}
      data-state={state}
    >
      <Card
        className="area-card__surface"
        style={{
          height: "100%",
          padding: compact ? "18px" : "20px",
          borderRadius: "var(--radius-lg)",
        }}
      >
        <h3 className="area-card__title">
          <span
            className="status-dot"
            data-state={state}
            aria-hidden="true"
          />
          <span>{title}</span>
        </h3>

        <div className="area-card__details">
          <span className="area-card__status" data-state={state}>
            {level}
          </span>
          <span className="area-card__count">
            {learnedConcepts} de {totalConcepts} aulas
          </span>
        </div>

        <div className="area-card__progress" data-state={state}>
          <ProgressBar value={progress} label={`Progresso em ${title}`} />

          <span>{formatPercent(progress)}</span>
        </div>
      </Card>
    </Link>
  );
}
