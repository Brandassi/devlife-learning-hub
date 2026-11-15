import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ConceptDetail, ConceptReference } from "../../types/Concept";
import Card from "../ui/Card";
import StatusDot from "../ui/StatusDot";

interface LearningPathProps {
  current: ConceptDetail;
}

function NavigationStep({
  label,
  concept,
  isCurrent = false,
  current,
}: {
  label: string;
  concept: ConceptReference | null;
  isCurrent?: boolean;
  current: ConceptDetail;
}) {
  const content = concept ? (
    <>
      {isCurrent && <StatusDot status={current.status} />}
      <span className="learning-path__title">{concept.title}</span>
      {isCurrent && (
        <span className="learning-path__meta">{current.area.title}</span>
      )}
    </>
  ) : (
    <span className="learning-path__meta">
      {label === "Aula anterior" ? "Início da trilha" : "Fim da trilha"}
    </span>
  );

  return (
    <li
      className={`learning-path__step${isCurrent ? " learning-path__step--current" : ""}`}
    >
      <span className="eyebrow">{label}</span>
      {isCurrent || concept === null ? (
        <div
          className={`learning-path__card${concept === null ? " learning-path__card--empty" : ""}`}
          aria-current={isCurrent ? "step" : undefined}
        >
          {content}
        </div>
      ) : (
        <Link to={paths.concept(concept.id)} className="learning-path__card">
          {content}
        </Link>
      )}
    </li>
  );
}

export default function LearningPath({ current }: LearningPathProps) {
  return (
    <Card
      className="learning-path-card"
      style={{ padding: "20px", borderRadius: "20px" }}
    >
      <h2 className="card-title">Navegação na trilha</h2>
      <ol className="learning-path learning-path--compact">
        <NavigationStep
          label="Aula anterior"
          concept={current.sequence.previous}
          current={current}
        />
        <NavigationStep
          label="Aula atual"
          concept={current}
          isCurrent
          current={current}
        />
        <NavigationStep
          label="Próxima aula"
          concept={current.sequence.next}
          current={current}
        />
      </ol>
    </Card>
  );
}
