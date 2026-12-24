import type { Interval, VideoProgress } from "../types/Progress";
import { coveredPercent, coveredSeconds, coverageReached, normalizeIntervals, unionOf } from "./videoCoverage";

// What a checkpoint of a YouTube lesson does to the lesson's progress record. Pure: the caller says what the player
// reported and what time it is.
//
//   - A lesson that is already COMPLETED is never touched again.
//   - Progress is the coverage (the stretches watched), not the position: the position only says where to resume.
//   - The stretches watched of ANOTHER video (or of a file played before) are not reused: a different video starts empty.
//   - A visit that watched nothing (opened, buffering, scrubbed) records nothing: opening a lesson never replaces its progress.
//   - It completes when covered / duration >= 98%, decided on the exact figures (97.99% does not complete) and only once.

export interface Checkpoint {
  videoId: string;
  // Where the player is, for resuming.
  position: number;
  duration: number;
  // What the player has watched in this visit; it is joined with what the record already holds for the SAME video.
  coverage: readonly Interval[];
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

export function applyYouTubeCheckpoint(previous: VideoProgress | undefined, checkpoint: Checkpoint, nowIso: string): VideoProgress | undefined {
  if (previous?.status === "COMPLETED") {
    return previous;
  }

  const duration = checkpoint.duration;

  if (!Number.isFinite(duration) || duration <= 0) {
    return previous;
  }

  const sameVideo = previous?.video?.id === checkpoint.videoId;
  const earlier = sameVideo && previous?.video !== undefined ? previous.video.coverage : [];
  const coverage = normalizeIntervals(unionOf(earlier, checkpoint.coverage), duration);
  const covered = coveredSeconds(coverage);

  if (covered <= 0) {
    return previous;
  }

  const completed = coverageReached(covered, duration);
  const position = Math.min(Math.max(Number.isFinite(checkpoint.position) ? checkpoint.position : 0, 0), duration);

  return {
    currentTime: round3(position),
    duration: round3(duration),
    watchedPercent: completed ? 100 : coveredPercent(covered, duration),
    status: completed ? "COMPLETED" : "IN_PROGRESS",
    startedAt: previous?.startedAt ?? nowIso,
    ...(completed ? { completedAt: nowIso } : {}),
    video: { source: "youtube", id: checkpoint.videoId, coverage },
  };
}

// Where a YouTube lesson resumes: the saved position of THAT video, unless the lesson is complete or the position is the end.
export function resumeSeconds(record: VideoProgress | undefined, videoId: string): number {
  if (record?.video?.id !== videoId || record.status === "COMPLETED" || record.duration <= 0) {
    return 0;
  }

  return record.currentTime > 0 && record.currentTime < record.duration - 1 ? Math.floor(record.currentTime) : 0;
}

// What a lesson already covered of THIS video.
export function coverageOf(record: VideoProgress | undefined, videoId: string): Interval[] {
  return record?.video?.id === videoId ? record.video.coverage : [];
}
