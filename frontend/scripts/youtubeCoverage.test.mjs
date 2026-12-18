import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// What counts as watched for a video we cannot play ourselves (the YouTube embed): the stretches that played while the
// player was PLAYING, never the position. Pure: the tracker is fed positions and moments, so every case is deterministic.

const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const coverage = await vite.ssrLoadModule("/src/services/videoCoverage.ts");
const checkpoints = await vite.ssrLoadModule("/src/services/youtubeProgress.ts");
const studyProgress = await vite.ssrLoadModule("/src/components/knowledge/studyProgressText.ts");
const merge = await vite.ssrLoadModule("/src/persistence/firestore/mergeRules.ts");
const sanitize = await vite.ssrLoadModule("/src/persistence/sanitize.ts");
test.after(() => vite.close());

const { CoverageTracker, normalizeIntervals, coveredSeconds, coverageReached, coveredPercent, parseTrackedVideo } = coverage;
const { applyYouTubeCheckpoint, resumeSeconds, coverageOf } = checkpoints;
const DURATION = 1000;
const NOW = "2026-12-11T12:00:00.000Z";

// Plays `seconds` of the video at `rate`, as the player would report it every 250 ms of wall time.
function watch(tracker, clock, from, seconds, rate = 1) {
  let position = from;
  let wall = clock.now;

  tracker.play(position, wall);

  for (let elapsed = 0; elapsed < seconds / rate; elapsed += 0.25) {
    wall += 250;
    position = Math.min(from + (elapsed + 0.25) * rate, from + seconds);
    tracker.tick(position, wall, rate);
  }

  tracker.stop(position, wall, rate);
  clock.now = wall;

  return position;
}

const checkpoint = (previous, tracker, position = 0, videoId = "NZDzuve7kho") =>
  applyYouTubeCheckpoint(previous, { videoId, position, duration: DURATION, coverage: tracker.coverage }, NOW);

test("intervals are joined, clamped to the video and counted once", () => {
  assert.deepEqual(normalizeIntervals([[10, 20], [15, 30], [30, 40], [50, 60]]), [[10, 40], [50, 60]]);
  assert.deepEqual(normalizeIntervals([[-5, 10], [990, 1500]], 1000), [[0, 10], [990, 1000]]);
  assert.deepEqual(normalizeIntervals([[5, 5], [9, 3], [Number.NaN, 4]]), []);
  assert.equal(coveredSeconds([[0, 10], [20, 25]]), 15);
});

test("97.99% does not complete, 98% does, with nothing rounded before the decision", () => {
  assert.equal(coverageReached(979.9, 1000), false);
  assert.equal(coverageReached(979.99, 1000), false);
  assert.equal(coverageReached(980, 1000), true);
  assert.equal(coverageReached(97.99, 100), false);
  assert.equal(coverageReached(98, 100), true);
  assert.equal(coverageReached(0, 0), false);
  assert.equal(coveredPercent(979.99, 1000), 97.99, "rounded down, so it never reads as 98");
  assert.equal(coveredPercent(979.999999, 1000), 97.99);
});

test("watching 97.99% leaves the lesson in progress; reaching 98% completes it, once, and it is never touched again", () => {
  const first = applyYouTubeCheckpoint(undefined, { videoId: "NZDzuve7kho", position: 979.9, duration: 1000, coverage: [[0, 979.9]] }, NOW);

  assert.equal(first.status, "IN_PROGRESS");
  assert.ok(first.watchedPercent < 98);
  assert.equal(first.completedAt, undefined);

  const done = applyYouTubeCheckpoint(first, { videoId: "NZDzuve7kho", position: 980, duration: 1000, coverage: [[0, 980]] }, "2026-12-11T12:05:00.000Z");

  assert.equal(done.status, "COMPLETED");
  assert.equal(done.watchedPercent, 100);
  assert.equal(done.completedAt, "2026-12-11T12:05:00.000Z");

  const again = applyYouTubeCheckpoint(done, { videoId: "NZDzuve7kho", position: 5, duration: 1000, coverage: [[0, 5]] }, "2026-12-11T13:00:00.000Z");

  assert.equal(again, done, "a completed lesson is left exactly as it is");
});

test("skipping to the end proves nothing: the jump is not watching", () => {
  const tracker = new CoverageTracker();
  const clock = { now: 0 };

  tracker.play(0, 0);
  tracker.tick(0.25, 250, 1);
  tracker.tick(990, 500, 1); // dragged the bar to the end in one step
  tracker.tick(990.25, 750, 1);
  tracker.stop(990.25, 750, 1);
  clock.now = 750;

  const progress = checkpoint(undefined, tracker, 990.25);

  assert.ok(coveredSeconds(tracker.coverage) < 1, "only the half second really watched counts");
  assert.equal(progress.status, "IN_PROGRESS");
  assert.ok(progress.watchedPercent < 1);
  assert.equal(progress.currentTime, 990.25, "the position is only where to resume");
});

test("an isolated ENDED event, a pause or buffering adds nothing", () => {
  const tracker = new CoverageTracker();

  tracker.stop(1000, 5000, 1); // ended with no PLAYING before it
  assert.deepEqual(tracker.coverage, []);

  tracker.play(100, 0);
  tracker.tick(100, 5000, 1); // buffering: five seconds of wall time and the position did not move
  tracker.tick(100.25, 5250, 1);
  assert.ok(coveredSeconds(tracker.coverage) <= 0.25);
});

test("watching the same stretch again does not raise the coverage", () => {
  const tracker = new CoverageTracker();
  const clock = { now: 0 };

  watch(tracker, clock, 0, 100);
  const once = coveredSeconds(tracker.coverage);

  watch(tracker, clock, 0, 100);
  watch(tracker, clock, 30, 40);

  assert.ok(Math.abs(coveredSeconds(tracker.coverage) - once) < 0.01);
  assert.ok(Math.abs(once - 100) < 0.3);
});

test("watching at 2x counts normally: 500 s of wall time cover 1000 s of video", () => {
  const tracker = new CoverageTracker();
  const clock = { now: 0 };

  watch(tracker, clock, 0, 1000, 2);

  assert.ok(coveredSeconds(tracker.coverage) > 999);
  assert.equal(checkpoint(undefined, tracker, 1000).status, "COMPLETED");
});

test("a half-speed viewing counts too, and a faster-than-possible advance does not", () => {
  const slow = new CoverageTracker();

  watch(slow, { now: 0 }, 0, 100, 0.5);
  assert.ok(Math.abs(coveredSeconds(slow.coverage) - 100) < 0.3);

  const cheat = new CoverageTracker();

  cheat.play(0, 0);

  for (let step = 1; step <= 10; step += 1) {
    cheat.tick(step * 50, step * 250, 1); // 50 s of video every 250 ms of wall time at 1x
  }

  assert.equal(coveredSeconds(cheat.coverage), 0);
});

test("pause, seek while paused, playback-rate changes and resume preserve only played stretches", () => {
  const tracker = new CoverageTracker();

  tracker.play(0, 0);
  tracker.tick(10, 10_000, 1);
  tracker.tick(30, 20_000, 2);
  tracker.stop(30, 20_000, 2);

  tracker.play(100, 40_000);
  tracker.tick(120, 50_000, 2);
  tracker.stop(120, 50_000, 2);

  assert.deepEqual(tracker.coverage, [[0, 30], [100, 120]]);
  assert.equal(coveredSeconds(tracker.coverage), 50);
  assert.equal(checkpoint(undefined, tracker, 120).status, "IN_PROGRESS");
});

test("progress copy distinguishes manual mode from measured effective coverage", () => {
  const hint = studyProgress.getStudyProgressHint;
  const manual = hint("IN_PROGRESS", 82, true, "manual");
  const tracked = hint("IN_PROGRESS", 82.4, true, "coverage");

  assert.match(manual, /Conclusão manual/);
  assert.doesNotMatch(manual, /98%/);
  assert.match(tracked, /Cobertura assistida: 82%/);
  assert.match(tracked, /98% de reprodução efetiva/);
  assert.doesNotMatch(hint("IN_PROGRESS", 82, true, "position"), /98%/);
});

test("closing and resuming keeps the coverage and the position of THAT video, and adds to it", () => {
  const first = new CoverageTracker();
  const clock = { now: 0 };
  const position = watch(first, clock, 0, 300);
  const saved = checkpoint(undefined, first, position);

  assert.equal(saved.status, "IN_PROGRESS");
  assert.equal(resumeSeconds(saved, "NZDzuve7kho"), 300);
  assert.equal(resumeSeconds(saved, "OTHERVIDEO1"), 0, "another video does not resume here");

  // A new visit starts from the saved coverage and watches the next stretch.
  const second = new CoverageTracker(coverageOf(saved, "NZDzuve7kho"));
  const next = watch(second, clock, 300, 700);
  const finished = checkpoint(saved, second, next);

  assert.equal(finished.status, "COMPLETED");
  assert.equal(finished.startedAt, saved.startedAt);
});

test("the percentage of another video is never reused: a different video starts empty", () => {
  const oldFile = { currentTime: 800, duration: 1000, watchedPercent: 80, status: "IN_PROGRESS", startedAt: "2026-11-01T10:00:00.000Z" };
  const tracker = new CoverageTracker();
  const clock = { now: 0 };
  const position = watch(tracker, clock, 0, 50);
  const progress = checkpoint(oldFile, tracker, position);

  assert.equal(progress.status, "IN_PROGRESS");
  assert.ok(progress.watchedPercent < 6, "the 80% of the MP4 is not carried over");
  assert.equal(progress.startedAt, "2026-11-01T10:00:00.000Z");

  // A record of video A is not joined with a visit to video B either.
  const other = checkpoint(progress, tracker, position, "BBBBBBBBBBB");

  assert.equal(other.video.id, "BBBBBBBBBBB");
  assert.ok(coveredSeconds(other.video.coverage) <= coveredSeconds(tracker.coverage) + 0.01);

  assert.equal(resumeSeconds(oldFile, "NZDzuve7kho"), 0, "a record with no tracked video does not resume a YouTube video");
});

test("a lesson already completed (by video, manual or exercise) is never changed by a checkpoint", () => {
  const completed = { currentTime: 0, duration: 0, watchedPercent: 100, status: "COMPLETED", completedAt: "2026-10-01T10:00:00.000Z" };
  const tracker = new CoverageTracker();

  watch(tracker, { now: 0 }, 0, 20);

  assert.equal(checkpoint(completed, tracker, 20), completed);
});

test("an invalid duration changes nothing", () => {
  const previous = { currentTime: 10, duration: 100, watchedPercent: 10, status: "IN_PROGRESS" };

  assert.equal(applyYouTubeCheckpoint(previous, { videoId: "NZDzuve7kho", position: 5, duration: 0, coverage: [[0, 5]] }, NOW), previous);
  assert.equal(applyYouTubeCheckpoint(undefined, { videoId: "NZDzuve7kho", position: 5, duration: Number.NaN, coverage: [[0, 5]] }, NOW), undefined);
});

test("opening a lesson, buffering or scrubbing without watching records nothing and never replaces existing progress", () => {
  const none = { videoId: "NZDzuve7kho", position: 700, duration: 1000, coverage: [] };

  assert.equal(applyYouTubeCheckpoint(undefined, none, NOW), undefined, "no record is created");

  const oldFile = { currentTime: 800, duration: 1000, watchedPercent: 80, status: "IN_PROGRESS" };

  assert.equal(applyYouTubeCheckpoint(oldFile, none, NOW), oldFile, "the 80% of the MP4 is kept until the video is really watched");
});

test("the tracked video survives the storage and the sync, and a damaged one is dropped", () => {
  const tracker = new CoverageTracker();
  const position = watch(tracker, { now: 0 }, 0, 200);
  const record = checkpoint(undefined, tracker, position);
  const stored = JSON.parse(JSON.stringify(record));
  const kept = sanitize.sanitizeProgress({ lastConceptId: null, concepts: { introducao: stored } }).value.concepts.introducao;

  assert.deepEqual(kept.video, record.video);
  assert.equal(parseTrackedVideo({ source: "youtube", id: "short", coverage: [] }), undefined);
  assert.equal(parseTrackedVideo({ source: "vimeo", id: "NZDzuve7kho", coverage: [] }), undefined);
  assert.equal(parseTrackedVideo({ source: "youtube", id: "NZDzuve7kho", coverage: [[1, "x"]] }), undefined);
  assert.equal(sanitize.sanitizeProgress({ lastConceptId: null, concepts: { introducao: { ...stored, video: { broken: true } } } }).value.concepts.introducao.video, undefined);
});

test("two devices that watched the same video have their stretches joined; different videos are not", () => {
  const a = { currentTime: 300, duration: 1000, watchedPercent: 30, status: "IN_PROGRESS", video: { source: "youtube", id: "NZDzuve7kho", coverage: [[0, 300]] } };
  const b = { currentTime: 800, duration: 1000, watchedPercent: 30, status: "IN_PROGRESS", video: { source: "youtube", id: "NZDzuve7kho", coverage: [[300, 700], [700, 1000]] } };
  const joined = merge.progress(a, b);

  assert.deepEqual(joined.video.coverage, [[0, 1000]]);
  assert.equal(joined.status, "COMPLETED");
  assert.equal(joined.watchedPercent, 100);

  const almost = merge.progress(a, { ...b, video: { ...b.video, coverage: [[300, 979]] } });

  assert.equal(almost.status, "IN_PROGRESS", "979 of 1000 s is not 98%");
  assert.ok(almost.watchedPercent < 98);

  const other = merge.progress(a, { ...b, video: { source: "youtube", id: "BBBBBBBBBBB", coverage: [[0, 1000]] }, watchedPercent: 99, status: "COMPLETED" });

  assert.notEqual(other.video?.id === "NZDzuve7kho" && other.video.coverage[0][1] === 1000, true, "another video's coverage is never joined");
});
