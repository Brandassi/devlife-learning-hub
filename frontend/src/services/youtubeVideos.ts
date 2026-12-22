import videoMap from "../data/youtubeVideoMap.json";
import { isFirebaseMode } from "../persistence/config";
import { isVideoId } from "./videoCoverage";

// The lessons that have a video on YouTube (the Java SE course of Universidade XTI), by concept id. The map is a file of
// the repository (src/data/youtubeVideoMap.json), checked by scripts/youtubeVideoMap.test.mjs: it never depends on the
// position of a playlist at run time. It is kept apart from the MP4 manifest and from VITE_VIDEOS_BASE_URL on purpose:
// those serve files, this embeds the official player.

export interface YouTubeVideoEntry {
  aula: string;
  titulo: string;
  videoId: string;
}

const entries: Record<string, YouTubeVideoEntry> = videoMap;

export function getYouTubeVideoId(conceptId: string): string | null {
  const entry = Object.hasOwn(entries, conceptId) ? entries[conceptId] : undefined;

  return entry !== undefined && isVideoId(entry.videoId) ? entry.videoId : null;
}

export function listYouTubeVideos(): Array<YouTubeVideoEntry & { conceptId: string }> {
  return Object.entries(entries).map(([conceptId, entry]) => ({ conceptId, ...entry }));
}

export const youtubeWatchUrl = (videoId: string): string => `https://www.youtube.com/watch?v=${videoId}`;

export const youtubeEmbedUrl = (videoId: string): string =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?playsinline=1&rel=0`;

// The embed is on in the Firebase mode; the MP4 files stay what the other modes play.
export const youtubeEmbedEnabled = (): boolean => isFirebaseMode();

// Counting the watched stretches of a YouTube video as lesson progress is OFF until the YouTube policies on individual
// progress, privacy and rewards have been checked (docs/youtube-videos.md). The embed is available either way.
export const youtubeTrackingEnabled = (): boolean => youtubeEmbedEnabled() && import.meta.env.VITE_YOUTUBE_PROGRESS_TRACKING === "true";
