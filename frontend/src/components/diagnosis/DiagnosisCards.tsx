import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type {
  AreaDiagnosis,
  MissedConcept,
  RiskConcept,
} from "../../types/Diagnosis";
import Card from "../ui/Card";
import ProgressBar from "../ui/ProgressBar";

export type DiagnosisTone = "positive" | "attention" | "neutral";

function CardFrame({
  title,
  hint,
  tone,
  children,
}: {
  title: string;
  hint: string;
  tone: DiagnosisTone;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="diagnosis-card" data-tone={tone}>
        <h3 className="card-title">{title}</h3>
        <p className="stat__hint analytics-note">{hint}</p>
        {children}
      </div>
    </Card>
  );
}

interface AreaListCardProps {
  title: string;
  hint: string;
  empty: string;
  tone: DiagnosisTone;
  areas: AreaDiagnosis[];
  // What the row shows on its right, the bar (0-100) and the line under it.
  value: (area: AreaDiagnosis) => string;
  bar: (area: AreaDiagnosis) => number;
  detail: (area: AreaDiagnosis) => string;
  // Areas not judged yet, said at the bottom.
  footnote?: string;
}

// A ranking of knowledge areas: used for the strong, weak, most failed and
// review-risk areas, which differ only in what they measure.
export function AreaListCard({
  title,
  hint,
  empty,
  tone,
  areas,
  value,
  bar,
  detail,
  footnote,
}: AreaListCardProps) {
  return (
    <CardFrame title={title} hint={hint} tone={tone}>
      {areas.length === 0 ? (
        <p className="study-section__empty diagnosis-empty">{empty}</p>
      ) : (
        <ul className="diagnosis-list">
          {areas.map((area) => (
            <li key={area.areaId}>
              <div className="diagnosis-row__head">
                <Link to={paths.knowledgeArea(area.areaId)}>{area.title}</Link>
                <strong>{value(area)}</strong>
              </div>

              <ProgressBar value={bar(area)} label={`${title}: ${area.title}`} />
              <p className="stat__hint diagnosis-row__detail">{detail(area)}</p>
            </li>
          ))}
        </ul>
      )}

      {footnote && <p className="stat__hint diagnosis-footnote">{footnote}</p>}
    </CardFrame>
  );
}

export function ConceptMissedCard({ concepts }: { concepts: MissedConcept[] }) {
  return (
    <CardFrame
      title="Conceitos mais errados"
      hint="Mais exercícios com a última tentativa errada primeiro"
      tone="attention"
    >
      {concepts.length === 0 ? (
        <p className="study-section__empty diagnosis-empty">
          Nenhum exercício errado até agora.
        </p>
      ) : (
        <ol className="ranking diagnosis-ranking">
          {concepts.map((concept) => (
            <li key={concept.conceptId}>
              <Link to={paths.concept(concept.conceptId)}>
                {concept.title}
                <span className="stat__hint">
                  {concept.areaTitle} · {concept.answered} de {concept.totalExercises}{" "}
                  respondidos · {countOf(concept.attempts, "tentativa", "tentativas")}
                  {concept.failedReviews > 0 &&
                    ` · ${countOf(concept.failedReviews, "revisão reprovada", "revisões reprovadas")}`}
                </span>
              </Link>
              <strong>
                {concept.wrong} {concept.wrong === 1 ? "errado" : "errados"}
              </strong>
            </li>
          ))}
        </ol>
      )}
    </CardFrame>
  );
}

export function RiskConceptsCard({ concepts }: { concepts: RiskConcept[] }) {
  return (
    <CardFrame
      title="Risco: muitas tentativas, pouco acerto"
      hint="Conceitos tentados várias vezes com acerto baixo: o problema parece ser entender, não praticar"
      tone="attention"
    >
      {concepts.length === 0 ? (
        <p className="study-section__empty diagnosis-empty">
          Nenhum conceito com muitas tentativas e acerto baixo.
        </p>
      ) : (
        <ol className="ranking diagnosis-ranking">
          {concepts.map((concept) => (
            <li key={concept.conceptId}>
              <Link to={paths.concept(concept.conceptId)}>
                {concept.title}
                <span className="stat__hint">
                  {concept.areaTitle} · {countOf(concept.attempts, "tentativa", "tentativas")} ·{" "}
                  {concept.accuracy}% de acerto
                  {concept.persistent > 0 &&
                    ` · ${concept.persistent} ainda ${concept.persistent === 1 ? "errado" : "errados"}`}
                </span>
              </Link>
              <span className="diagnosis-level" data-level={concept.level}>
                {concept.level === "high" ? "Risco alto" : "Risco médio"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </CardFrame>
  );
}
