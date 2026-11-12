import type { ConceptStatus } from "../../types/Concept";
import Card from "../ui/Card";
import ConceptNotes from "./ConceptNotes";
import StudyProgressBlock from "./StudyProgressBlock";

interface StudyWorkspaceProps {
  conceptId: string;
  status: ConceptStatus;
  hasVideo: boolean;
}

export default function StudyWorkspace({
  conceptId,
  status,
  hasVideo,
}: StudyWorkspaceProps) {
  return (
    <Card>
      <h2 className="card-title">Espaço de estudo</h2>

      <StudyProgressBlock
        conceptId={conceptId}
        status={status}
        hasVideo={hasVideo}
      />

      <ConceptNotes key={conceptId} conceptId={conceptId} />
    </Card>
  );
}
