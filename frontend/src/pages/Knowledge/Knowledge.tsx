import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";
import Search from "../../components/search/Search";
import { useAsyncData } from "../../hooks/useAsyncData";
import { getKnowledgeAreas } from "../../services/knowledgeService";

export default function Knowledge() {
  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);

  if (!knowledgeAreas) {
    return null;
  }

  return (
    <>
      <h1 className="page-title">
        Conhecimento
      </h1>

      <p className="page-subtitle" style={{ marginBottom: "24px" }}>
        Consulte conceitos por tema e área de conhecimento; para saber o que
        estudar agora e seguir a próxima aula, use a Jornada.
      </p>

      <div
        style={{
          marginBottom: "32px",
        }}
      >
        <Search />
      </div>

      <div className="home-knowledge-grid">
        {knowledgeAreas.map((area) => (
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
    </>
  );
}