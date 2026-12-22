import videoManifest from "../generated/videoManifest.json";
import { videoAssetUrl } from "../utils/videoAssetUrl";
import { findCourseLessonVideo } from "./courseService";
import { getYouTubeVideoId, youtubeEmbedEnabled, youtubeTrackingEnabled } from "./youtubeVideos";
import { extractYouTubeVideoId } from "./youtubePlaylistService";

// Keys are concept IDs with a matching <conceptId>.mp4 in public/videos.
const manifest: Record<string, { file: string }> = videoManifest;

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
