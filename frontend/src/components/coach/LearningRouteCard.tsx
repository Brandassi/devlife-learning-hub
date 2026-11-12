import { Circle, CircleCheck, CirclePlay } from "lucide-react";
import { Link } from "react-router-dom";
import { countOf, plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { LearningRoute, RouteStep } from "../../types/Coach";
import { conceptStatusMeta } from "../../utils/status";
import ProgressBar from "../ui/ProgressBar";

const roleIcons = {
  completed: CircleCheck,
  current: CirclePlay,
  next: Circle,
} as const;

function describeStep(step: RouteStep): string {
  if (step.role === "current") {
    return `Você está aqui · ${conceptStatusMeta[step.status].label}`;
  }

  if (step.role === "next" && step.unmetPrerequisites > 0) {
    return `${countOf(step.unmetPrerequisites, "pré-requisito pendente", "pré-requisitos pendentes")} · ${step.areaTitle}`;
  }

  return step.areaTitle;
}

function Step({ step }: { step: RouteStep }) {
  const Icon = roleIcons[step.role];

  return (
    <li
      className={`coach-route__step coach-route__step--${step.role}`}
      aria-current={step.role === "current" ? "step" : undefined}
    >
      <span className="coach-route__marker" aria-hidden="true">
        <Icon size={18} strokeWidth={1.7} />
      </span>

      <Link to={paths.concept(step.conceptId)} className="coach-route__link">
        <span className="coach-route__title">{step.title}</span>
        <span className="coach-route__meta">{describeStep(step)}</span>
      </Link>
    </li>
  );
}

// The guided route: what is done, where the learner is and what comes next.
export default function LearningRouteCard({ route }: { route: LearningRoute }) {
  const hiddenCompleted = route.completedCount - route.completed.length;
  const percent =
    route.totalCount === 0
      ? 0
      : (route.completedCount / route.totalCount) * 100;

  return (
    <article className="coach-card coach-route-card">
      <header className="coach-card__head">
        <span className="eyebrow">Trilha recomendada</span>
        <span className="coach-route__summary">
          {route.completedCount} de {route.totalCount}{" "}
          {plural(route.completedCount, "concluído", "concluídos")}
        </span>
      </header>

      <ProgressBar value={percent} label="Conceitos concluídos da trilha" />

      <div
        className="coach-route__viewport"
        role="region"
        aria-label="Trilha de aprendizado recomendada"
        tabIndex={0}
      >
        <ol className="coach-route">
          {hiddenCompleted > 0 && (
            <li className="coach-route__more">
              +{" "}
              {countOf(hiddenCompleted, "concluído antes", "concluídos antes")}
            </li>
          )}

          {route.completed.map((step) => (
            <Step key={step.conceptId} step={step} />
          ))}

          {route.current ? (
            <Step step={route.current} />
          ) : (
            <li className="coach-route__more">
              Você passou por todos os conceitos da trilha.
            </li>
          )}

          {route.next.map((step) => (
            <Step key={step.conceptId} step={step} />
          ))}

          {route.remainingCount > 0 && (
            <li className="coach-route__more">
              +{" "}
              {countOf(
                route.remainingCount,
                "conceito adiante",
                "conceitos adiante",
              )}
            </li>
          )}
        </ol>
      </div>
    </article>
  );
}
