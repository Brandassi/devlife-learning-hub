import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { Mission, MissionType } from "../../types/Missions";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import { presentMission } from "./missionText";

const emptyEyebrows: Record<MissionType, string> = {
  main: "Missão principal",
  review: "Missão de revisão",
  mastery: "Missão de domínio",
};

// A mission card with nothing to ask for: the slot keeps its place so the row
// stays even.
export function EmptyMissionCard({
  type,
  message,
}: {
  type: MissionType;
  message: string;
}) {
  return (
    <article className="coach-card mission-card" data-tone="neutral">
      <header className="coach-card__head">
        <span className="eyebrow">{emptyEyebrows[type]}</span>
      </header>

      <p className="study-section__empty coach-action__empty">{message}</p>
    </article>
  );
}

// One mission: what to do, how far it is, why it matters and what it is worth.
export default function MissionCard({ mission }: { mission: Mission }) {
  const {
    icon: Icon,
    tone,
    eyebrow,
    chip,
    badge,
    title,
    detail,
    objective,
    progressLabel,
    why,
    rewardTitle,
    rewards,
    button,
  } = presentMission(mission);

  return (
    <article
      className="coach-card mission-card"
      data-tone={tone}
      data-completed={mission.completed || undefined}
    >
      <div className="mission-card__body">
        <header className="coach-card__head">
          <span className="eyebrow">{eyebrow}</span>

          <span className={`coach-level coach-level--${chip.level}`}>
            <span className="coach-level__dot" aria-hidden="true" />
            {chip.label} · <strong>{chip.tag}</strong>
          </span>
        </header>

        <p className="coach-action__badge">
          <span className="coach-action__icon" aria-hidden="true">
            <Icon size={14} strokeWidth={1.8} />
          </span>
          {badge}
        </p>

        <h3 className="coach-action__title mission-card__title">
          <Link to={paths.concept(mission.conceptId)}>{title}</Link>
        </h3>

        <p className="stat__hint coach-action__detail">{detail}</p>

        <p className="mission-card__objective">{objective}</p>

        <div className="mission-card__progress">
          <ProgressBar
            value={mission.progress.percent}
            label={`Progresso da missão: ${progressLabel}`}
          />
          <p className="mission-card__progress-label">
            <span>{progressLabel}</span>
            <strong>{mission.progress.percent}%</strong>
          </p>
        </div>
      </div>

      <div className="mission-card__side">
        <section
          className="coach-why mission-card__block"
          aria-label="Por que importa"
        >
          <h4 className="coach-why__title">Por que importa</h4>
          <p className="mission-card__text">{why}</p>
        </section>

        <section className="mission-card__block" aria-label={rewardTitle}>
          <h4 className="coach-why__title">{rewardTitle}</h4>
          <ul className="chip-list">
            {rewards.map((reward) => (
              <li key={reward} className="chip mission-card__reward">
                {reward}
              </li>
            ))}
          </ul>
        </section>

        <Button
          to={button.to}
          variant={button.variant}
          className="coach-action__button"
        >
          {button.label}
        </Button>
      </div>
    </article>
  );
}
