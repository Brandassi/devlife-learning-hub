import type { ConceptContent } from "../../types/ConceptContent";
import { conceptSectionIds } from "../../routes";
import Card from "../ui/Card";
import {
  LearningObjectives,
  PracticalTakeaways,
  StudySummary,
  TopicsCovered,
} from "./ConceptStudyBlocks";

// Summary, key topics, learning objectives and practical takeaways of a
// concept. Renders nothing for a concept without content.
export default function StudyGuide({
  content,
}: {
  content: ConceptContent | null;
}) {
  if (content === null) {
    return null;
  }

  return (
    <Card id={conceptSectionIds["study-guide"]}>
      <h2 className="card-title">Guia de estudo</h2>

      <StudySummary summary={content.summary} heading="h3" />

      <div className="study-guide__columns">
        <TopicsCovered topics={content.topics} heading="h3" />
        <LearningObjectives objectives={content.objectives} heading="h3" />
      </div>

      <PracticalTakeaways takeaways={content.takeaways} heading="h3" />
    </Card>
  );
}
