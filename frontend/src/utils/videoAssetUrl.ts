// Where the lesson videos are served from. Locally they live in public/videos (links to a folder on the
// developer's machine); in production they are too large for the deploy, so VITE_VIDEOS_BASE_URL points
// to the external host that serves "<conceptId>.mp4" (no trailing slash needed).
const configured = import.meta.env.VITE_VIDEOS_BASE_URL?.trim();

export const VIDEOS_BASE_PATH = configured
  ? configured.replace(/\/+$/, "")
  : `${import.meta.env.BASE_URL}videos`;

export const videoAssetUrl = (file: string): string => `${VIDEOS_BASE_PATH}/${encodeURIComponent(file)}`;
