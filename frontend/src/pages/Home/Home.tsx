import Card from "../../components/ui/Card";
import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";

import { Link } from "react-router-dom";
import { useMemo } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useResume } from "../../hooks/useResume";
import { useReviewValue } from "../../hooks/useReview";
import { useStudyPlan } from "../../hooks/useStudyPlan";
import { paths } from "../../routes";
import { getAnalyticsDashboard } from "../../services/analyticsService";
import { getLearningCoach } from "../../services/learningCoachService";
import {
  getKnowledgeAreas,
  getRecentConcepts,
} from "../../services/knowledgeService";
import { conceptStatusMeta } from "../../utils/status";
import GraphPreview from "../../components/graph/GraphPreview";
import SearchTrigger from "../../components/search/SearchTrigger";
import LearningCoachSection from "../../components/coach/LearningCoachSection";
import StudyPlanSection from "../../components/coach/plan/StudyPlanSection";
import DailyMissionsSection from "../../components/missions/DailyMissionsSection";
import ResumeCard from "../../components/resume/ResumeCard";
import ConceptMastery from "../../components/mastery/ConceptMastery";
import LearningAnalytics from "../../components/review/LearningAnalytics";
import ReviewQueueSection from "../../components/review/ReviewQueueSection";
import StatusDot from "../../components/ui/StatusDot";
import XPProgressCard from "../../components/xp/XPProgressCard";

export default function Home() {

  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);
  const { data: concepts } = useAsyncData(getRecentConcepts);
  const dashboard = useReviewValue(getAnalyticsDashboard);
  // The coach and the plan reuse the dashboard: nothing is calculated twice.
  const coach = useMemo(() => getLearningCoach(new Date(), dashboard), [dashboard]);
  const plan = useStudyPlan(dashboard);
  const resume = useResume(plan);

  if (!knowledgeAreas || !concepts) {
    return null;
  }

  return (
    <>
      <div className="home-header">
        <div>
          <h1 className="home-title">
            DevLife Learning OS
          </h1>

          <p className="page-subtitle" style={{ marginBottom: "8px", fontSize: "15px" }}>
            Seu segundo cérebro técnico
          </p>

          <p
            style={{
              maxWidth: "60ch",
              margin: "0 0 32px",
              color: "var(--text-quiet)",
              fontSize: "14px",
              lineHeight: "1.55",
            }}
          >
            Organize o conhecimento, conecte conceitos e visualize sua jornada de aprendizado em uma rede de conhecimento em constante evolução.
          </p>
        </div>

        <div className="home-header__search">
          <SearchTrigger label="Buscar conceitos, notas, conteúdo e recursos" />
        </div>
      </div>

      <ResumeCard decision={resume} plan={plan} />

      <XPProgressCard />

      <h2 className="home-section-title">
        Coach de Aprendizado
      </h2>

      <LearningCoachSection coach={coach} />

      <h2 className="home-section-title">
        Plano de Estudo
      </h2>

      <StudyPlanSection plan={plan} />

      <h2 className="home-section-title">
        Missões de Hoje
      </h2>

      <DailyMissionsSection coach={coach} />

      <h2 className="home-section-title">
        Fila de revisão
      </h2>

      <ReviewQueueSection />

      <h2 className="home-section-title">
        Análises de aprendizado
      </h2>

      <LearningAnalytics />

      <h2 className="home-section-title">
        Áreas de conhecimento
      </h2>

      <div
        className="home-knowledge-grid"
      >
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

      <h2 className="home-section-title">
        Conceitos recentes
      </h2>

      <div className="home-concepts-grid">
        {concepts.map(concept => (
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

      <h2 className="home-section-title">
        Grafo de conhecimento
      </h2>

      <GraphPreview />
    </>
  );
}
