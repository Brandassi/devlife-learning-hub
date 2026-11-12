import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ConceptLink, ConceptSequence } from "../../types/Concept";
import {
  pickPrimaryNext,
  pickPrimaryPrerequisite,
} from "../../utils/learningPath";
import Card from "../ui/Card";
import StatusDot from "../ui/StatusDot";

interface LearningPathProps {
  current: ConceptLink;
  before: ConceptLink[];
  after: ConceptLink[];
  sequence: ConceptSequence;
}

interface StepProps {
  label: string;
  concept: ConceptLink | null;
  emptyText: string;
  extra: number;
  extraLabel: string;
  tone: "prerequisite" | "current" | "next";
}

function StepBody({ concept }: { concept: ConceptLink }) {
  return (
    <>
      <span className="learning-path__title">
        <StatusDot status={concept.status} />
        {concept.title}
      </span>
      <span className="learning-path__meta">{concept.area.title}</span>
    </>
  );
}

function PathStep({
  label,
  concept,
  emptyText,
  extra,
  extraLabel,
  tone,
}: StepProps) {
  return (
    <li className={`learning-path__step learning-path__step--${tone}`}>
      <span className="eyebrow">{label}</span>

      {concept ? (
        <>
          {tone === "current" ? (
            <div className="learning-path__card" aria-current="step">
              <StepBody concept={concept} />
            </div>
          ) : (
            <Link
              to={paths.concept(concept.id)}
              className="learning-path__card"
            >
              <StepBody concept={concept} />
            </Link>
          )}

          {extra > 0 && (
            <span className="learning-path__more">
              +{extra} {extraLabel}
            </span>
          )}
        </>
      ) : (
        <div className="learning-path__card learning-path__card--empty">
          {emptyText}
        </div>
      )}
    </li>
  );
}

export default function LearningPath({
  current,
  before,
  after,
  sequence,
}: LearningPathProps) {
  const prerequisite = pickPrimaryPrerequisite(before, sequence);
  const next = pickPrimaryNext(after, sequence);

  return (
    <Card style={{ padding: "24px", borderRadius: "24px" }}>
      <h2 className="card-title">Trilha de aprendizado</h2>

      <ol className="learning-path">
        <PathStep
          label="Pré-requisito"
          concept={prerequisite}
          emptyText="Ponto de partida"
          extra={Math.max(before.length - 1, 0)}
          extraLabel="pré-requisitos a mais"
          tone="prerequisite"
        />

        <PathStep
          label="Você está aqui"
          concept={current}
          emptyText=""
          extra={0}
          extraLabel=""
          tone="current"
        />

        <PathStep
          label="Próximo"
          concept={next}
          emptyText="Fim desta trilha"
          extra={Math.max(after.length - 1, 0)}
          extraLabel="liberações a mais"
          tone="next"
        />
      </ol>
    </Card>
  );
}
