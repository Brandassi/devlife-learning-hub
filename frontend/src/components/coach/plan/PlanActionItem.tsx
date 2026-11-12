import { Clock } from "lucide-react";
import { Link } from "react-router-dom";
import { paths } from "../../../routes";
import type { PlanAction } from "../../../types/StudyPlan";
import Button from "../../ui/Button";
import {
  actionButton,
  actionPath,
  actionTitle,
  describeFact,
  impactLabels,
  kindLabels,
  tierLabel,
} from "./planText";

// One recommendation of a session: what to do, why, how long, how much it matters.
export default function PlanActionItem({
  action,
  index,
}: {
  action: PlanAction;
  index: number;
}) {
  return (
    <li className="plan-action" data-kind={action.kind}>
      <span className="plan-action__index" aria-hidden="true">
        {index}
      </span>

      <div className="plan-action__body">
        <div className="plan-action__head">
          <span className="eyebrow">{kindLabels[action.kind]}</span>
          <span className="plan-tier" data-rank={action.rank}>
            {tierLabel(action)}
          </span>
        </div>

        <Link to={paths.concept(action.conceptId)} className="plan-action__title">
          {actionTitle(action)}
        </Link>
        <span className="concept-path__meta">{action.areaTitle}</span>

        <div className="plan-action__meta">
          <span className="plan-action__time">
            <Clock size={13} strokeWidth={1.8} aria-hidden="true" />
            {action.partial ? `${action.minutes} min (parte)` : `${action.minutes} min`}
          </span>
          <span className={`coach-level coach-level--${action.impact}`}>
            <span className="coach-level__dot" aria-hidden="true" />
            {impactLabels[action.impact]}
          </span>
          <span className="stat__hint" title="Pontos de domínio do conceito que a ação pode somar">
            até +{Math.round(action.gain)} pts de domínio
          </span>
        </div>

        <ul className="plan-action__reasons" aria-label="Por quê">
          {action.reasons.map((fact) => (
            <li key={fact.code}>{describeFact(fact)}</li>
          ))}
        </ul>

        {action.focusTopics.length > 0 && (
          <p className="stat__hint plan-action__focus">
            Foco: {action.focusTopics.slice(0, 3).join("; ")}
          </p>
        )}
      </div>

      <Button
        to={actionPath(action)}
        size="sm"
        variant={action.rank <= 3 ? "warning" : "neutral"}
        className="plan-action__button"
      >
        {actionButton(action)}
      </Button>
    </li>
  );
}
