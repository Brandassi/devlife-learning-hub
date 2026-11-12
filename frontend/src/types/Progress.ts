import type { ConceptStatus } from "./Concept";

// Video watching progress stored for one concept.
export interface VideoProgress {
  // Last playback position, in seconds. Used to resume.
  currentTime: number;
  duration: number;
  // Furthest point reached, 0-100.
  watchedPercent: number;
  status: ConceptStatus;
  // When the video was first played, and when it reached the completion
  // threshold (ISO 8601). Absent for progress recorded before dates were kept:
  // those are never given a date they did not have.
  startedAt?: string;
  completedAt?: string;
}
