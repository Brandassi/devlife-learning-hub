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
  const { color: accentColor, label: level } = getProgressMeta(progress);
  const state =
    progress >= 100 ? "completed" : progress > 0 ? "in-progress" : "not-started";

  return (
    <Link
      to={paths.knowledgeArea(id)}
      className={`card-link area-card${compact ? " area-card--compact" : ""}`}
    >
      <Card
        className="area-card__surface"
        style={{
          height: "100%",
          padding: compact ? "16px" : "20px",
          borderRadius: "20px",
          background: compact ? "#FFFFFF" : undefined,
          border: compact ? "1px solid #E2E8F0" : undefined,
        }}
      >
        <h3 className="area-card__title">
          <span
            className="status-dot"
            style={{ background: accentColor }}
            aria-hidden="true"
          />
          {title}
        </h3>

        <div className="area-card__details">
          <span className="area-card__status" data-state={state} style={{ color: accentColor }}>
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
