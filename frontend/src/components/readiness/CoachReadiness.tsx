import { useConceptReadiness } from "../../hooks/useReadiness";
import ReadinessChip from "./ReadinessChip";
import { describeProgress } from "./readinessText";

// The readiness of the concept the coach recommends, in one line.
export default function CoachReadiness({ conceptId }: { conceptId: string }) {
  const readiness = useConceptReadiness(conceptId);

  if (readiness === null) {
    return null;
  }

  return (
    <p className="coach-readiness" aria-label="Prontidão do conceito">
      <ReadinessChip level={readiness.level} />
      <span>
        Prontidão {readiness.score}% · {describeProgress(readiness)}
      </span>
    </p>
  );
}
