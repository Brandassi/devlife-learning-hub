import DiagnosisSection from "../../components/diagnosis/DiagnosisSection";
import LearningInsightsSection from "../../components/insights/LearningInsightsSection";
import AccuracySection from "../../components/analytics/AccuracySection";
import AreaPerformanceSection from "../../components/analytics/AreaPerformanceSection";
import ConceptRankingSection from "../../components/analytics/ConceptRankingSection";
import MasteryDistributionSection from "../../components/analytics/MasteryDistributionSection";
import LearningAnalytics from "../../components/review/LearningAnalytics";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { useReviewValue } from "../../hooks/useReview";
import { useLearningDiagnosis } from "../../hooks/useLearningDiagnosis";
import { paths } from "../../routes";
import { getAnalyticsDashboard } from "../../services/analyticsService";

export default function Analytics() {
  const dashboard = useReviewValue(getAnalyticsDashboard);
  const diagnosis = useLearningDiagnosis();

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Análises</h1>

      <LearningAnalytics />

      <h2 className="home-section-title">Diagnóstico de Aprendizado</h2>
      <DiagnosisSection diagnosis={diagnosis} />

      <h2 className="home-section-title">Insights de aprendizado</h2>
      <LearningInsightsSection insights={dashboard.insights} />

      <h2 className="home-section-title">Domínio</h2>
      <MasteryDistributionSection mastery={dashboard.mastery} />

      <h2 className="home-section-title">Taxa de acerto</h2>
      <AccuracySection
        overview={dashboard.overview}
        practiceByType={dashboard.practiceByType}
      />

      <h2 className="home-section-title">Áreas de conhecimento</h2>
      <AreaPerformanceSection areas={dashboard.areas} />

      <h2 className="home-section-title">Conceitos</h2>
      <ConceptRankingSection
        mostMastered={dashboard.mostMastered}
        leastMastered={dashboard.leastMastered}
      />
    </>
  );
}
