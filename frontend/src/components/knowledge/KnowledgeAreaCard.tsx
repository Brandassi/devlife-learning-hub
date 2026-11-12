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
}

export default function KnowledgeAreaCard({
  id,
  title,
  progress,
  learnedConcepts,
  totalConcepts,
}: KnowledgeAreaCardProps) {
  const { color: accentColor, label: level } = getProgressMeta(progress);

  return (
    <Link
      to={paths.knowledgeArea(id)}
      className="card-link area-card"
    >
      <Card
        style={{
          height: "100%",
          padding: "20px",
          borderRadius: "20px",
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

        <p className="stat__hint" style={{ marginTop: "12px" }}>
          <span style={{ color: accentColor }}>{level}</span>
          {" · "}
          {learnedConcepts} / {totalConcepts} conceitos
        </p>

        <div className="area-card__progress">
          <ProgressBar value={progress} label={`Progresso em ${title}`} />

          <span>{formatPercent(progress)}</span>
        </div>

      </Card>
    </Link>
  );
}
