import videoManifest from "../generated/videoManifest.json";
import { videoAssetUrl } from "../utils/videoAssetUrl";
import { findCourseLessonVideo } from "./courseService";
import { getYouTubeVideoId, youtubeEmbedEnabled, youtubeTrackingEnabled } from "./youtubeVideos";
import { extractYouTubeVideoId } from "./youtubePlaylistService";

// Keys are concept IDs with a matching <conceptId>.mp4 in public/videos.
const manifest: Record<string, { file: string }> = videoManifest;
const verifiedVideoCache = new Map<string, Promise<boolean>>();

export function clearVerifiedVideoCache(): void {
  verifiedVideoCache.clear();
}

export interface VideoProbeHeaders {
  get(name: string): string | null;
}

export interface VideoProbeResponseLike {
  ok: boolean;
  status: number;
  headers: VideoProbeHeaders;
}

function hasMp4FtypBox(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 // p
  );
}

function looksLikeMarkup(bytes: Uint8Array): boolean {
  let offset = 0;
  while (offset < bytes.length && (bytes[offset] === 0x20 || bytes[offset] === 0x09 || bytes[offset] === 0x0a || bytes[offset] === 0x0d)) {
    offset += 1;
  }
  return offset < bytes.length && bytes[offset] === 0x3c; // '<' (e.g. <!DOCTYPE html> / <html>)
}

// Rejects SPA rewrites (which answer 200 or 206 with text/html) and missing assets.
export function isPlayableVideoProbeResponse(
  response: VideoProbeResponseLike,
  sampleBytes?: Uint8Array | null,
): boolean {
  if (!response.ok || (response.status !== 200 && response.status !== 206)) {
    return false;
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase().trim();
  if (
    !contentType ||
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml") ||
    contentType.includes("text/plain") ||
    contentType.includes("application/json") ||
    contentType.includes("text/xml") ||
    contentType.includes("application/xml")
  ) {
    return false;
  }

  const isBinaryVideoType =
    contentType.startsWith("video/") ||
    contentType.includes("mp4") ||
    contentType.includes("application/octet-stream");
  if (!isBinaryVideoType) {
    return false;
  }

  if (sampleBytes !== undefined && sampleBytes !== null) {
    if (sampleBytes.length === 0 || looksLikeMarkup(sampleBytes)) {
      return false;
    }
    if (sampleBytes.length >= 8 && !hasMp4FtypBox(sampleBytes)) {
      return false;
    }
  }

  return true;
}

export async function probeLocalVideoAvailability(
  url: string,
  fetchImpl: typeof fetch | undefined = typeof fetch === "function" ? fetch : undefined,
): Promise<boolean> {
  const normalizedUrl = url.trim();
  if (!normalizedUrl || !fetchImpl) {
    return false;
  }

  const useDefaultFetch = typeof fetch === "function" && fetchImpl === fetch;
  const cached = useDefaultFetch ? verifiedVideoCache.get(normalizedUrl) : undefined;
  if (cached) {
    return cached;
  }

  const checkPromise = (async () => {
    try {
      const head = await fetchImpl(normalizedUrl, { method: "HEAD", cache: "no-store" });
      if (head.status !== 405 && head.status !== 501) {
        return isPlayableVideoProbeResponse(head);
      }

      const ranged = await fetchImpl(normalizedUrl, {
        method: "GET",
        cache: "no-store",
        headers: { Range: "bytes=0-15" },
      });
      const buffer = new Uint8Array(await ranged.arrayBuffer());
      return isPlayableVideoProbeResponse(ranged, buffer);
    } catch {
      return false;
    }
  })();

  if (useDefaultFetch) {
    verifiedVideoCache.set(normalizedUrl, checkPromise);
  }
  return checkPromise;
}

export async function filterAvailableLocalVideos<T extends { url: string }>(
  candidates: readonly T[],
  fetchImpl?: typeof fetch,
): Promise<T[]> {
  if (candidates.length === 0) {
    return [];
  }

  const checks = await Promise.all(
    candidates.map(async (candidate) => ({
      candidate,
      available: await probeLocalVideoAvailability(candidate.url, fetchImpl),
    })),
  );

  return checks.filter((item) => item.available).map((item) => item.candidate);
}

// Video filenames are derived directly from the concept ID; custom courses may
// also bind a concept or lesson to a YouTube embed URL or a paired local .mp4.
export function getVideoUrl(conceptId: string): string | null {
  const customLesson = findCourseLessonVideo(conceptId);
  if (customLesson?.videoUrl) {
    return customLesson.videoUrl;
  }

  if (!Object.hasOwn(manifest, conceptId)) {
    return null;
  }

  return videoAssetUrl(`${conceptId}.mp4`);
}

export function isYouTubeEmbedUrl(url: string | null): boolean {
  if (!url) {
    return false;
  }
  return /youtube\.com\/embed\/|youtu\.be\//i.test(url);
}

// What plays for a lesson: a video the course author attached, the YouTube embed (Firebase mode), or the MP4 file.
export type LessonVideo =
  | { kind: "youtube"; videoId: string }
  | { kind: "file"; url: string };

export type LessonProgressMode = "coverage" | "position" | "manual";

interface LessonVideoSources {
  custom: string | null;
  youtubeId: string | null;
  fileUrl: string | null;
  embed: boolean;
}

// The choice, alone: what the author attached wins; then YouTube when the embed is on; then the file.
export function pickLessonVideo({ custom, youtubeId, fileUrl, embed }: LessonVideoSources): LessonVideo | null {
  if (custom) {
    const customYouTubeId = extractYouTubeVideoId(custom);
    if (customYouTubeId) {
      return { kind: "youtube", videoId: customYouTubeId };
    }
    return { kind: "file", url: custom };
  }

  if (embed && youtubeId) {
    return { kind: "youtube", videoId: youtubeId };
  }

  return fileUrl ? { kind: "file", url: fileUrl } : null;
}

export function getLessonVideo(conceptId: string): LessonVideo | null {
  const custom = findCourseLessonVideo(conceptId)?.videoUrl ?? null;
  const fileUrl = Object.hasOwn(manifest, conceptId) ? videoAssetUrl(`${conceptId}.mp4`) : null;

  return pickLessonVideo({ custom, youtubeId: getYouTubeVideoId(conceptId), fileUrl, embed: youtubeEmbedEnabled() });
}

export function lessonProgressMode(lesson: LessonVideo | null, trackingEnabled: boolean): LessonProgressMode {
  if (lesson === null) {
    return "manual";
  }

  if (lesson.kind === "youtube") {
    return trackingEnabled ? "coverage" : "manual";
  }

  return isYouTubeEmbedUrl(lesson.url) ? "manual" : "position";
}

export function getLessonProgressMode(conceptId: string): LessonProgressMode {
  return lessonProgressMode(getLessonVideo(conceptId), youtubeTrackingEnabled());
}

export const hasLessonVideo = (conceptId: string): boolean => getLessonVideo(conceptId) !== null;
