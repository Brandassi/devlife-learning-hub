import { useResumeShortcut } from "../../hooks/useResume";
import type { LearningCoach } from "../../types/Coach";
import LearningRouteCard from "./LearningRouteCard";
import NextActionCard from "./NextActionCard";
import WeeklyGoalCard from "./WeeklyGoalCard";

// Coach de Aprendizado: the next action, the guided route and the weekly goal.
// The page computes the coach, so the sections that read it share one result.
export default function LearningCoachSection({ coach }: { coach: LearningCoach }) {
  // With a guided session running, the coach's action is the session.
  const sessionRunning = useResumeShortcut()?.state === "session";

  return (
    <div className="coach-section">
      <div className="coach-grid">
        <NextActionCard action={coach.action} sessionRunning={sessionRunning} />
        <LearningRouteCard route={coach.route} />
        <WeeklyGoalCard goal={coach.weeklyGoal} />
      </div>
    </div>
  );
}
