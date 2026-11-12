import type { ActionPresentation } from "./coachText";

// How much a recommendation matters: the level and the word for it.
export default function PriorityChip({
  level,
  levelLabel,
  tag,
}: Pick<ActionPresentation, "level" | "levelLabel" | "tag">) {
  return (
    <span className={`coach-level coach-level--${level}`}>
      <span className="coach-level__dot" aria-hidden="true" />
      {levelLabel} · <strong>{tag}</strong>
    </span>
  );
}
