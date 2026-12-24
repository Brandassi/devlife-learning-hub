import type { ConceptStatus } from "./Concept";

// A stretch of a video, in seconds: [start, end].
export type Interval = readonly [number, number];

// What a record keeps of a video that cannot be played by the app itself (the YouTube embed): which video it was and
// which stretches of it were watched. The position of a video says nothing about whether the stretches before it were
// seen, so progress is measured on this (services/videoCoverage.ts).
export interface TrackedVideo {
  source: "youtube";
  id: string;
  // Sorted, apart from one another.
  coverage: Interval[];
}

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
  // Only for a video tracked by coverage: the video it refers to is never confused with another one.
  video?: TrackedVideo;
}
