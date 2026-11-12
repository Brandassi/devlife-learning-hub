import videoManifest from "../generated/videoManifest.json";

// Keys are concept IDs with a matching <conceptId>.mp4 in public/videos.
const manifest: Record<string, { file: string }> = videoManifest;

const VIDEOS_BASE_PATH = `${import.meta.env.BASE_URL}videos`;

// Video filenames are derived directly from the concept ID; lesson metadata
// does not participate in lookup.
export function getVideoUrl(conceptId: string): string | null {
  if (!Object.hasOwn(manifest, conceptId)) {
    return null;
  }

  return `${VIDEOS_BASE_PATH}/${encodeURIComponent(conceptId)}.mp4`;
}
