import contentJson from "../generated/conceptContent.json";
import type { ConceptContent } from "../types/ConceptContent";

// conceptContent.json is keyed by conceptId: the lookup never goes through
// titles, lesson numbers or any hand-written mapping.
const content: Record<string, ConceptContent> = contentJson;

function isComplete(entry: ConceptContent | undefined): entry is ConceptContent {
  return (
    entry !== undefined &&
    entry.summary.trim() !== "" &&
    entry.topics.length > 0 &&
    entry.objectives.length > 0 &&
    entry.takeaways.length > 0
  );
}

// Returns null when the concept has no content, so callers render nothing.
export function getConceptContent(conceptId: string): ConceptContent | null {
  const entry = Object.hasOwn(content, conceptId)
    ? content[conceptId]
    : undefined;

  return isComplete(entry) ? entry : null;
}
