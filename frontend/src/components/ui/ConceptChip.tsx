import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ConceptReference, ConceptStatus } from "../../types/Concept";
import StatusDot from "./StatusDot";

interface ConceptChipProps {
  concept: ConceptReference & { status?: ConceptStatus };
  accent?: boolean;
}

export default function ConceptChip({
  concept,
  accent = false,
}: ConceptChipProps) {
  return (
    <Link
      to={paths.concept(concept.id)}
      className={`chip${accent ? " chip--accent" : ""}`}
    >
      {concept.status && <StatusDot status={concept.status} />}
      {concept.title}
    </Link>
  );
}
