import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ExplainedCoachAction } from "../../types/Coach";
import Button from "../ui/Button";
import CoachWhy from "./CoachWhy";
import PriorityChip from "./PriorityChip";
import { presentAction } from "./coachText";

// The coach's recommendation and its reasons, for pages other than Home.
export default function CoachRationale({
  action,
}: {
  action: ExplainedCoachAction | null;
}) {
  if (!action) {
    return (
      <div className="coach-section">
        <article className="coach-card" data-tone="neutral">
          <p className="study-section__empty">
            Nenhuma ação pendente: você está em dia com o curso.
          </p>
        </article>
      </div>
    );
  }

  const { tone, badge, detail, button, ...level } = presentAction(action);

  return (
    <div className="coach-section">
      <article className="coach-card coach-rationale" data-tone={tone}>
        <div className="coach-rationale__summary">
          <header className="coach-card__head">
            <span className="eyebrow">{badge}</span>
            <PriorityChip
              level={level.level}
              levelLabel={level.levelLabel}
              tag={level.tag}
            />
          </header>

          <h3 className="coach-action__title">
            <Link to={paths.concept(action.conceptId)}>{action.title}</Link>
          </h3>

          <p className="stat__hint coach-action__detail">{detail}</p>

          <Button to={button.to} variant={button.variant} className="coach-action__button">
            {button.label}
          </Button>
        </div>

        <CoachWhy action={action} />
      </article>
    </div>
  );
}
