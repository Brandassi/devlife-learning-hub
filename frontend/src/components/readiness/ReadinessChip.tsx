import type { ReadinessLevel } from "../../types/Readiness";
import { levelLabels } from "./readinessText";

// The level of a concept's readiness as a pill: the colour follows the level
// and the word says the same, so it never depends on colour alone.
export default function ReadinessChip({ level }: { level: ReadinessLevel }) {
  return (
    <span className="readiness-chip" data-level={level}>
      {levelLabels[level]}
    </span>
  );
}
