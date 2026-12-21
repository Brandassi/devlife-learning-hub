import { getResourceByConceptId } from "./resourceService";
import { getVideoProgress } from "./progressService";

function parseDuration(duration: string): number {
  return duration
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0);
}

export function getVideoStudySeconds(conceptIds: readonly string[]): number {
  let seconds = 0;

  for (const conceptId of conceptIds) {
    const progress = getVideoProgress(conceptId);

    if (progress === null) {
      continue;
    }

    if (progress.duration > 0) {
      seconds += (progress.duration * progress.watchedPercent) / 100;
    } else if (progress.status === "COMPLETED") {
      seconds += parseDuration(getResourceByConceptId(conceptId)?.duration ?? "");
    }
  }

  return Math.round(seconds);
}
