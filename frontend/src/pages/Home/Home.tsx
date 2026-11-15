import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import GraphPreview from "../../components/graph/GraphPreview";
import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";
import MascotSpotlight from "../../components/mascot/MascotSpotlight";
import SearchTrigger from "../../components/search/SearchTrigger";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import {
  getConcepts,
  getKnowledgeAreas,
  getRecentConcepts,
} from "../../services/knowledgeService";
import { startLesson } from "../../services/progressService";
import { getNextRecommendedLesson } from "../../utils/learningPath";
import { conceptStatusMeta } from "../../utils/status";

export default function Home() {
  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);
  const { data: concepts } = useAsyncData(getRecentConcepts);
  const { data: path } = useAsyncData(getConcepts);

  if (!knowledgeAreas || !concepts || !path) {
    return null;
  }

  const nextLesson = getNextRecommendedLesson(path);

  return (
    <>
      <MascotSpotlight
        variant="hero"
        title="Pronto para a próxima aula?"
        text="Continue de onde parou: sua jornada de treinamento está logo abaixo."
      />

      <div className="home-header">
        <div>
          <h1 className="home-title">UniGCB Learning OS</h1>
          <p className="page-subtitle" style={{ marginBottom: "28px", fontSize: "16px" }}>
            Plataforma de Desenvolvimento e Capacitação Técnica
          </p>
        </div>

        <div className="home-header__search">
          <SearchTrigger label="Buscar conceitos, notas, conteúdo e recursos" />
        </div>
      </div>

      <Card style={{ padding: "20px", borderRadius: "20px" }}>
        <span className="eyebrow">
          {nextLesson?.status === "IN_PROGRESS" ? "Continuar aula" : "Próxima aula"}
        </span>
        <h2 className="card-title" style={{ marginTop: "8px" }}>
          {nextLesson?.title ?? "Trilha concluída"}
        </h2>
        <p className="stat__hint" style={{ marginTop: "6px" }}>
          {nextLesson
            ? nextLesson.status === "IN_PROGRESS"
              ? "Retome a aula em andamento."
              : "Primeira aula não concluída na ordem da trilha."
            : "Você concluiu todas as aulas da trilha."}
        </p>
        {nextLesson && (
          <div style={{ marginTop: "14px" }}>
            <Button
              to={paths.concept(nextLesson.id)}
              variant="primary"
              onClick={() => {
                if (nextLesson.status === "NOT_STARTED") startLesson(nextLesson.id);
              }}
            >
              {nextLesson.status === "IN_PROGRESS" ? "Continuar aula" : "Começar aula"}
            </Button>
          </div>
        )}
      </Card>

      <h2 className="home-section-title">Áreas de conhecimento</h2>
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

      <h2 className="home-section-title">Conceitos recentes</h2>
      <div className="home-concepts-grid">
        {concepts.map((concept) => (
          <Link
            key={concept.id}
            to={paths.concept(concept.id)}
            className="card-link"
          >
            <Card style={{ padding: "16px 18px", borderRadius: "20px" }}>
              <h3 className="card-title" style={{ fontSize: "16px" }}>
                {concept.title}
              </h3>

              <p
                className="stat__hint"
                style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px" }}
              >
                <StatusDot status={concept.status} />
                {conceptStatusMeta[concept.status].label}
              </p>
            </Card>
          </Link>
        ))}
      </div>

      <h2 className="home-section-title">Grafo de conhecimento</h2>
      <GraphPreview />
    </>
  );
}
