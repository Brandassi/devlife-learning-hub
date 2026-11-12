import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ExplainedCoachAction } from "../../types/Coach";
import Button from "../ui/Button";
import CoachReadiness from "../readiness/CoachReadiness";
import CoachWhy from "./CoachWhy";
import PriorityChip from "./PriorityChip";
import { presentAction } from "./coachText";

// The one primary recommendation of the coach, and why it comes first.
export default function NextActionCard({
  action,
  sessionRunning = false,
}: {
  action: ExplainedCoachAction | null;
  // A guided session is in progress: the one action is to resume it.
  sessionRunning?: boolean;
}) {
  if (!action) {
    return (
      <article className="coach-card coach-action" data-tone="neutral">
        <header className="coach-card__head">
          <span className="eyebrow">Próxima ação</span>
        </header>
        <p className="study-section__empty coach-action__empty">
          Nenhuma ação pendente: você está em dia com o curso.
        </p>
      </article>
    );
  }

  const { icon: Icon, tone, badge, detail, button, ...level } = presentAction(action);
  // Readiness is about studying a concept: a review or a reinforcement is of
  // one the learner already went through.
  const studies =
    action.kind === "in-progress-concept" || action.kind === "next-concept";

  return (
    <article className="coach-card coach-action" data-tone={tone}>
      <header className="coach-card__head">
        <span className="eyebrow">Próxima ação</span>
        <PriorityChip level={level.level} levelLabel={level.levelLabel} tag={level.tag} />
      </header>

      <p className="coach-action__badge">
        <span className="coach-action__icon" aria-hidden="true">
          <Icon size={14} strokeWidth={1.8} />
        </span>
        {badge}
      </p>

      <h3 className="coach-action__title">
        <Link to={paths.concept(action.conceptId)}>{action.title}</Link>
      </h3>

      <p className="stat__hint coach-action__detail">{detail}</p>

      {studies && <CoachReadiness conceptId={action.conceptId} />}

      <CoachWhy action={action} />

      {sessionRunning ? (
        <>
          <p className="stat__hint coach-action__detail">
            Há uma sessão em andamento: o Coach continua por ela.
          </p>
          <Button to={paths.session} variant="neutral" className="coach-action__button">
            Retomar sessão
          </Button>
        </>
      ) : (
        <Button to={button.to} variant={button.variant} className="coach-action__button">
          {button.label}
        </Button>
      )}
    </article>
  );
}
