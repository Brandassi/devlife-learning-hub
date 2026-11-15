import { Link } from "react-router-dom";
import { paths } from "../../routes";
import type { ConceptReference, ConceptStatus } from "../../types/Concept";
import StatusDot from "./StatusDot";

interface ConceptChipProps {
  concept: ConceptReference & { status?: ConceptStatus };
}

export default function ConceptChip({
  concept,
}: ConceptChipProps) {
  return (
    <Link
      to={paths.concept(concept.id)}
      className="chip"
    >
      {concept.status && <StatusDot status={concept.status} />}
      {concept.title}
    </Link>
  );
}
