import { useCallback } from "react";
import { useReviewValue } from "../../hooks/useReview";
import { getDailyMissions } from "../../services/missionService";
import type { LearningCoach } from "../../types/Coach";
import MissionCard, { EmptyMissionCard } from "./MissionCard";

// Missões de Hoje: the coach's recommendation as the main mission, the review
// that needs attention and the concept closest to mastery.
export default function DailyMissionsSection({ coach }: { coach: LearningCoach }) {
  const read = useCallback(() => getDailyMissions(new Date(), coach), [coach]);
  const missions = useReviewValue(read);
  const { main, review, mastery } = missions;

  return (
    <div className="coach-section">
      <div className="mission-grid">
        {main ? (
          <MissionCard mission={main} />
        ) : (
          <EmptyMissionCard
            type="main"
            message="Nenhuma missão principal: o curso está em dia."
          />
        )}

        {review ? (
          <MissionCard mission={review} />
        ) : (
          <EmptyMissionCard
            type="review"
            message={
              main?.goal === "complete-review"
                ? "Nenhuma outra revisão pendente além da missão principal."
                : "Nenhuma revisão pendente no momento."
            }
          />
        )}

        {mastery ? (
          <MissionCard mission={mastery} />
        ) : (
          <EmptyMissionCard
            type="mastery"
            message="Nenhum conceito iniciado está perto do domínio."
          />
        )}
      </div>
    </div>
  );
}
