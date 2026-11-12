import { Play } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useGuidedSession } from "../../hooks/useGuidedSession";
import { paths } from "../../routes";
import { progressOf } from "../../services/guidedSessionEngine";
import { startGuidedSession } from "../../services/guidedSessionStore";
import type { SessionMinutes, StudyPlan } from "../../types/StudyPlan";
import Button from "../ui/Button";

// Turns the plan's session into a guided one. The session is the one shown: its
// actions are the ones the Coach selected for this length. With a session
// already running, it resumes that one instead of starting another.
export default function StartSessionButton({
  plan,
  minutes,
  primary = false,
}: {
  plan: StudyPlan;
  minutes: SessionMinutes;
  // The one primary action of the screen is the resume card's: this button is
  // only primary when it stands in for it.
  primary?: boolean;
}) {
  const navigate = useNavigate();
  const running = useGuidedSession();
  const session = plan.sessions.find((item) => item.minutes === minutes);

  if (running !== null && running.finishedAt === null) {
    const progress = progressOf(running);

    return (
      <div className="plan-start">
        <Button variant={primary ? "primary" : "neutral"} onClick={() => navigate(paths.session)}>
          <Play size={15} strokeWidth={2} aria-hidden="true" />
          Retomar sessão
        </Button>
        <span className="stat__hint">
          {progress.currentNumber === null
            ? "todas as etapas encerradas"
            : `etapa ${progress.currentNumber} de ${progress.total}`}{" "}
          · ~{progress.remainingMinutes} min restantes
        </span>
      </div>
    );
  }

  const canStart = (session?.actions.length ?? 0) > 0;

  return (
    <div className="plan-start">
      <Button
        variant={primary ? "primary" : "neutral"}
        disabled={!canStart}
        onClick={() => {
          if (startGuidedSession(plan, minutes)) {
            navigate(paths.session);
          }
        }}
      >
        <Play size={15} strokeWidth={2} aria-hidden="true" />
        Iniciar sessão de {minutes} min
      </Button>
      <span className="stat__hint">
        {canStart
          ? "Faz as etapas em sequência, sem sair da tela"
          : "Nada cabe nesta duração: escolha uma sessão mais longa"}
      </span>
    </div>
  );
}
