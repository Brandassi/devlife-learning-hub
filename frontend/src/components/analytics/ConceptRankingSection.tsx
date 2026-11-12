import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { RankedConcept } from "../../types/Analytics";
import Card from "../ui/Card";

interface RankingProps {
  title: string;
  hint: string;
  empty: string;
  concepts: RankedConcept[];
}

function Ranking({ title, hint, empty, concepts }: RankingProps) {
  return (
    <Card>
      <h3 className="card-title">{title}</h3>
      <p className="stat__hint analytics-note">{hint}</p>

      {concepts.length === 0 ? (
        <p className="study-section__empty analytics-note">{empty}</p>
      ) : (
        <ol className="ranking">
          {concepts.map((concept) => (
            <li key={concept.conceptId}>
              <Link to={paths.concept(concept.conceptId)}>
                {concept.title}
                <span className="stat__hint">{concept.areaTitle}</span>
              </Link>
              <strong>{concept.percentage}%</strong>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

interface ConceptRankingSectionProps {
  mostMastered: RankedConcept[];
  leastMastered: RankedConcept[];
}

export default function ConceptRankingSection({
  mostMastered,
  leastMastered,
}: ConceptRankingSectionProps) {
  return (
    <div className="analytics-grid">
      <Ranking
        title="Mais dominados"
        hint="Maior domínio primeiro"
        empty="Nenhum conceito tem domínio ainda. Assista a uma aula ou responda um exercício para começar."
        concepts={mostMastered}
      />

      <Ranking
        title="Menos dominados"
        hint="Entre os conceitos já iniciados"
        empty="Nenhum conceito iniciado ainda."
        concepts={leastMastered}
      />
    </div>
  );
}
