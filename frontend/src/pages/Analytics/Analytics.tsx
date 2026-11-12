import CoachInsightsSection from "../../components/coach/advisor/CoachInsightsSection";
import CoachRationale from "../../components/coach/CoachRationale";
import DiagnosisSection from "../../components/diagnosis/DiagnosisSection";
import LearningInsightsSection from "../../components/insights/LearningInsightsSection";
import MistakeIntelligenceSection from "../../components/mistakes/MistakeIntelligenceSection";
import AccuracySection from "../../components/analytics/AccuracySection";
import AreaPerformanceSection from "../../components/analytics/AreaPerformanceSection";
import ConceptRankingSection from "../../components/analytics/ConceptRankingSection";
import MasteryDistributionSection from "../../components/analytics/MasteryDistributionSection";
import XPProgressionSection from "../../components/analytics/XPProgressionSection";
import LearningAnalytics from "../../components/review/LearningAnalytics";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { useMemo } from "react";
import { useReviewValue } from "../../hooks/useReview";
import { useLearningDiagnosis } from "../../hooks/useLearningDiagnosis";
import { useMistakeIntelligence } from "../../hooks/useMistakeIntelligence";
import { paths } from "../../routes";
import { getAnalyticsDashboard } from "../../services/analyticsService";
import { getCoachInsights } from "../../services/coachInsightsService";
import { getLearningCoach } from "../../services/learningCoachService";

export default function Analytics() {
  const dashboard = useReviewValue(getAnalyticsDashboard);
  const diagnosis = useLearningDiagnosis();
  const mistakes = useMistakeIntelligence();
  // The coach reuses the dashboard: nothing is calculated twice.
  const coach = useMemo(
    () => getLearningCoach(new Date(), dashboard),
    [dashboard],
  );
  const insights = useMemo(() => getCoachInsights(coach), [coach]);

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Análises</h1>

      <p className="page-subtitle">
        Seu progresso de aprendizado: XP, domínio, taxa de acerto e onde focar a seguir.
      </p>

      <LearningAnalytics />

      <h2 className="home-section-title">Insights de aprendizado</h2>
      <LearningInsightsSection insights={dashboard.insights} />

      <h2 className="home-section-title">Diagnóstico de aprendizado</h2>
      <DiagnosisSection diagnosis={diagnosis} />

      <h2 className="home-section-title">Inteligência de erros</h2>
      <MistakeIntelligenceSection intelligence={mistakes} />

      <h2 className="home-section-title">Por que o coach recomenda isso</h2>
      <CoachRationale action={coach.action} />

      <h2 className="home-section-title">Conselheiro de aprendizado</h2>
      <CoachInsightsSection action={coach.action} insights={insights} />

      <h2 className="home-section-title">XP e níveis</h2>
      <XPProgressionSection xp={dashboard.xp} />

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
