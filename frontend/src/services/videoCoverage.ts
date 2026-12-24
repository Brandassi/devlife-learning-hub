import type { Interval, TrackedVideo } from "../types/Progress";
import { COMPLETION_THRESHOLD } from "../utils/status";

// How much of a video was actually watched, as opposed to how far it was scrubbed. The position of a video (what
// resumes) says nothing about whether the stretches before it were seen, so for a video we cannot play ourselves (the
// YouTube embed) the progress is the union of the stretches that played while the player was PLAYING.
//
// Pure: no player, no clock, no storage. The tracker is fed what the player reported and the time it was reported at,
// so every rule can be checked alone (scripts/youtubeCoverage.test.mjs).

export type { Interval, TrackedVideo };

const EPSILON = 0.001;
const MAX_INTERVALS = 400;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export const isVideoId = (value: unknown): value is string => typeof value === "string" && VIDEO_ID.test(value);

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

// Sorts, clamps to the video, drops what is empty and joins stretches that overlap or touch.
export function normalizeIntervals(intervals: readonly Interval[], duration?: number): Interval[] {
  const limit = duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const usable = intervals
    .map(([start, end]): [number, number] => [Math.max(0, Math.min(start, limit)), Math.max(0, Math.min(end, limit))])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end - start > 0)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];

  for (const [start, end] of usable) {
    const last = merged[merged.length - 1];

    if (last !== undefined && start <= last[1] + EPSILON) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  // A pathological record cannot grow without bound: the smallest gaps are bridged first, and only when there are too many.
  while (merged.length > MAX_INTERVALS) {
    let best = 0;
    let bestGap = Number.POSITIVE_INFINITY;

    for (let index = 1; index < merged.length; index += 1) {
      const gap = merged[index][0] - merged[index - 1][1];

      if (gap < bestGap) {
        bestGap = gap;
        best = index - 1;
      }
    }

    merged.splice(best, 2, [merged[best][0], merged[best + 1][1]]);
  }

  return merged.map(([start, end]) => [round3(start), round3(end)]);
}

export function coveredSeconds(intervals: readonly Interval[]): number {
  return intervals.reduce((total, [start, end]) => total + (end - start), 0);
}

// Whether enough of the video was watched: covered / duration >= 98%. Compared as covered * 100 >= 98 * duration, so
// nothing is rounded before the decision (97.99% is not 98%).
export function coverageReached(covered: number, duration: number): boolean {
  return Number.isFinite(covered) && Number.isFinite(duration) && duration > 0 && covered * 100 >= COMPLETION_THRESHOLD * duration;
}

// The percentage shown, always rounded DOWN to two decimals: a rounded 97.999 would read as 98.
export function coveredPercent(covered: number, duration: number): number {
  if (!Number.isFinite(covered) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }

  return Math.min(100, Math.floor((covered / duration) * 10000) / 100);
}

export function unionOf(...lists: readonly (readonly Interval[])[]): Interval[] {
  return normalizeIntervals(lists.flat());
}

// The video part of a stored record, or undefined when it is missing or not valid.
export function parseTrackedVideo(value: unknown): TrackedVideo | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }

  const { source, id, coverage } = value as Record<string, unknown>;

  if (source !== "youtube" || !isVideoId(id) || !Array.isArray(coverage)) {
    return undefined;
  }

  const intervals: Interval[] = [];

  for (const item of coverage) {
    if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== "number" || typeof item[1] !== "number") {
      return undefined;
    }

    intervals.push([item[0], item[1]]);
  }

  return { source: "youtube", id, coverage: normalizeIntervals(intervals) };
}

// Watching, measured while the player plays ---------------------------------------------------------------------

// A stretch only counts when the position moved forward by about what the wall clock and the speed allow: a jump
// (skipping ahead or back) moves far more, a stall (buffering, pause) moves nothing, and neither is watching.
const SLACK_RATIO = 1.25;
const SLACK_SECONDS = 0.3;

export class CoverageTracker {
  private intervals: Interval[];
  private anchor: { position: number; at: number } | null = null;

  constructor(initial: readonly Interval[] = []) {
    this.intervals = normalizeIntervals(initial);
  }

  // The player started (or went back to) playing at this position.
  play(position: number, nowMs: number): void {
    this.anchor = Number.isFinite(position) ? { position, at: nowMs } : null;
  }

  // The player reported its position while playing, at this speed.
  tick(position: number, nowMs: number, rate: number): void {
    if (!Number.isFinite(position)) {
      return;
    }

    const anchor = this.anchor;

    this.anchor = { position, at: nowMs };

    if (anchor === null) {
      return;
    }

    const wallSeconds = Math.max(0, (nowMs - anchor.at) / 1000);
    const speed = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const advance = position - anchor.position;

    if (advance > 0 && advance <= wallSeconds * speed * SLACK_RATIO + SLACK_SECONDS) {
      this.intervals = normalizeIntervals([...this.intervals, [anchor.position, position]]);
    }
  }

  // Paused, buffering, ended, or the player went away: nothing is being watched until play() again.
  stop(position: number, nowMs: number, rate: number): void {
    if (this.anchor !== null) {
      this.tick(position, nowMs, rate);
    }

    this.anchor = null;
  }

  // The player jumped (the viewer scrubbed): the next ticks start from the new position.
  seeked(position: number, nowMs: number): void {
    if (this.anchor !== null) {
      this.anchor = Number.isFinite(position) ? { position, at: nowMs } : null;
    }
  }

  get coverage(): Interval[] {
    return this.intervals;
  }
}
