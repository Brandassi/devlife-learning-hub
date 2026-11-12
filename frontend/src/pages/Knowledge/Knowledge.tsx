import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";
import Search from "../../components/search/Search";
import { useAsyncData } from "../../hooks/useAsyncData";
import {
  getKnowledgeAreas,
  getKnowledgeInsights,
} from "../../services/knowledgeService";
import ConceptExplorer from "../../components/knowledge/ConceptExplorer";
import CoverageReport from "../../components/review/CoverageReport";

export default function Knowledge() {
  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);

  const { data: insights } = useAsyncData(getKnowledgeInsights);

  if (!knowledgeAreas || !insights) {
    return null;
  }

  return (
    <>

      <h1 className="page-title">
        Conhecimento
      </h1>

      <p className="page-subtitle" style={{ marginBottom: "24px" }}>
        Explore seus domínios de aprendizado.
      </p>

      <div
        style={{
          marginBottom: "32px",
        }}
      >
        <Search />
      </div>

      <div className="home-knowledge-grid">
        {knowledgeAreas.map(area => (

          <KnowledgeAreaCard
            key={area.id}
            id={area.id}
            title={area.title}
            progress={area.progress}
            learnedConcepts={area.learnedConcepts}
            totalConcepts={area.totalConcepts}
          />

        ))}
      </div>

      <ConceptExplorer insights={insights} />

      <h2 className="home-section-title">
        Cobertura da prática
      </h2>

      <CoverageReport />

    </>
  );
}