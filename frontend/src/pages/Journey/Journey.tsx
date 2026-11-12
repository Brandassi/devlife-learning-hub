import { useCallback } from "react";
import JourneyHero from "../../components/journey/JourneyHero";
import {
  CurrentFocusCard,
  NextStepCard,
} from "../../components/journey/JourneyFocusCards";
import JourneyRoadmap from "../../components/journey/JourneyRoadmap";
import JourneyReadiness from "../../components/journey/JourneyReadiness";
import JourneySummary from "../../components/journey/JourneySummary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { useReviewValue } from "../../hooks/useReview";
import { paths } from "../../routes";
import { getJourney } from "../../services/journeyService";
import { getLearningCoach } from "../../services/learningCoachService";

export default function Journey() {
  const coach = useReviewValue(getLearningCoach);
  const read = useCallback(() => getJourney(coach), [coach]);
  const journey = useReviewValue(read);

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />

      <h1 className="page-title">Jornada</h1>

      <p className="page-subtitle">
        Onde você está no caminho completo de Java: o que já foi feito, o foco
        atual, o próximo passo e o mapa de todos os conceitos.
      </p>

      <div className="coach-section">
        <JourneyHero journey={journey} />
      </div>

      <h2 className="home-section-title">Resumo</h2>
      <div className="coach-section">
        <JourneySummary journey={journey} />
      </div>

      <h2 className="home-section-title">Foco atual e próximo passo</h2>
      <div className="coach-section">
        <div className="journey-focus-grid">
          <CurrentFocusCard focus={journey.focus} />
          <NextStepCard next={journey.next} />
        </div>
      </div>

      <h2 className="home-section-title">Prontidão dos próximos conceitos</h2>
      <div className="coach-section">
        <JourneyReadiness readiness={journey.readiness} />
      </div>

      <h2 className="home-section-title">Roteiro de aprendizado</h2>
      <JourneyRoadmap
        journey={journey}
        focusId={journey.focus?.conceptId ?? null}
      />
    </>
  );
}
