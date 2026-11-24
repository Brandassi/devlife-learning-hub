import type { ConceptStatus } from "../../types/Concept";
import { conceptStatusMeta } from "../../utils/status";

interface StatusDotProps {
  status: ConceptStatus;
}

export default function StatusDot({ status }: StatusDotProps) {
  const { label, color } = conceptStatusMeta[status];

  return (
    <span
      className={`status-dot${status === "COMPLETED" ? " celebrate-pop" : ""}`}
      style={{ background: color }}
      role="img"
      aria-label={label}
      title={label}
    />
  );
}
