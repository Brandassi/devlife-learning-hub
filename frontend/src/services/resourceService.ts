import conceptsJson from "../generated/concepts.json";
import resourcesJson from "../generated/CourseResources.json";
import type { CourseResource } from "../types/Resource";

// CourseResources.json is keyed by lesson, not by concept. Each lesson title
// ends with the concept title ("... - 004 - Hello World"), which links the two.
const conceptIdByTitle = new Map<string, string>(
  conceptsJson.map((concept) => [concept.title, concept.id]),
);

const LESSON_TITLE_PREFIX = /^.* - \d+ - /;

const resourceByConceptId = new Map<string, CourseResource>();

for (const lesson of resourcesJson) {
  const conceptId = conceptIdByTitle.get(
    lesson.videoTitle.replace(LESSON_TITLE_PREFIX, ""),
  );

  if (conceptId) {
    resourceByConceptId.set(conceptId, {
      conceptId,
      lessonNumber: lesson.lessonNumber,
      videoTitle: lesson.videoTitle,
      duration: lesson.duration,
    });
  }
}

// Returns null when the concept has no lesson attached, so callers can fall back.
export function getResourceByConceptId(
  conceptId: string,
): CourseResource | null {
  return resourceByConceptId.get(conceptId) ?? null;
}
