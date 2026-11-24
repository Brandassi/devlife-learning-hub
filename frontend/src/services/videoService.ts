import videoManifest from "../generated/videoManifest.json";
import { findCourseLessonVideo } from "./courseService";

// Keys are concept IDs with a matching <conceptId>.mp4 in public/videos.
const manifest: Record<string, { file: string }> = videoManifest;

const VIDEOS_BASE_PATH = `${import.meta.env.BASE_URL}videos`;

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

  return `${VIDEOS_BASE_PATH}/${encodeURIComponent(conceptId)}.mp4`;
}

export function isYouTubeEmbedUrl(url: string | null): boolean {
  if (!url) {
    return false;
  }
  return /youtube\.com\/embed\/|youtu\.be\//i.test(url);
}
