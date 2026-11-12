import contentJson from "../generated/conceptContent.json";
import type { ConceptContent, ContentCoverage } from "../types/ConceptContent";
import { concepts as generatedConcepts } from "./generatedData";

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

export function getContentCoverage(): ContentCoverage {
  const missing = generatedConcepts
    .filter(({ id }) => getConceptContent(id) === null)
    .map(({ id }) => id);

  return {
    totalConcepts: generatedConcepts.length,
    withContent: generatedConcepts.length - missing.length,
    missing,
  };
}
