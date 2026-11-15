import MascotSpotlight from "../../components/mascot/MascotSpotlight";
import Card from "../../components/ui/Card";
import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";

import { Link } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useResume } from "../../hooks/useResume";
import { useReviewValue } from "../../hooks/useReview";
import { useStudyPlan } from "../../hooks/useStudyPlan";
import { paths } from "../../routes";
import { getAnalyticsDashboard } from "../../services/analyticsService";
import {
  getKnowledgeAreas,
  getRecentConcepts,
} from "../../services/knowledgeService";
import { conceptStatusMeta } from "../../utils/status";
import GraphPreview from "../../components/graph/GraphPreview";
import SearchTrigger from "../../components/search/SearchTrigger";
import StudyPlanSection from "../../components/coach/plan/StudyPlanSection";
import ResumeCard from "../../components/resume/ResumeCard";
import ConceptMastery from "../../components/mastery/ConceptMastery";
import StatusDot from "../../components/ui/StatusDot";

export default function Home() {
  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);
  const { data: concepts } = useAsyncData(getRecentConcepts);
  const dashboard = useReviewValue(getAnalyticsDashboard);
  const plan = useStudyPlan(dashboard);
  const resume = useResume(plan);

  if (!knowledgeAreas || !concepts) {
    return null;
  }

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

      <ResumeCard decision={resume} plan={plan} />

      <h2 className="home-section-title">Plano de Estudo</h2>
      <StudyPlanSection plan={plan} />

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
              <ConceptMastery conceptId={concept.id} />
            </Card>
          </Link>
        ))}
      </div>

      <h2 className="home-section-title">Grafo de conhecimento</h2>
      <GraphPreview />
    </>
  );
}
