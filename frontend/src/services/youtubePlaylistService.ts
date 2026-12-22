import type { CourseVideoLesson } from "../types/Course";
import { loadYouTubeIframeApi } from "./youtubeIframeApi";
import type { YouTubePlayer } from "./youtubeIframeApi";

const API_BASE = "https://www.googleapis.com/youtube/v3/playlistItems";
const OEMBED_BASE = "https://www.youtube.com/oembed";
const MAX_PLAYLIST_ITEMS = 250;
const API_PAGE_SIZE = 50;
const OEMBED_CONCURRENCY = 4;
const OEMBED_TIMEOUT_MS = 6_000;
const IFRAME_TIMEOUT_MS = 15_000;
const PRIVATE_OR_REMOVED_TITLES = new Set(["private video", "deleted video"]);

export class PlaylistImportError extends Error {
  readonly code: "invalid-url" | "unavailable" | "empty" | "network" | "api";

  constructor(
    message: string,
    code: "invalid-url" | "unavailable" | "empty" | "network" | "api",
  ) {
    super(message);
    this.name = "PlaylistImportError";
    this.code = code;
  }
}

export interface ImportedPlaylist {
  playlistId: string;
  playlistTitle?: string;
  authorName?: string;
  lessons: CourseVideoLesson[];
  totalResults: number;
  ignoredCount: number;
  titleFallbackCount: number;
  truncated: boolean;
  source: "data-api" | "iframe";
}

interface PlaylistOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  loadIframePlaylist?: (playlistId: string) => Promise<string[]>;
  titleForVideo?: (videoId: string, fetchImpl: typeof fetch, timeoutMs?: number) => Promise<string | null>;
  maxItems?: number;
  oembedTimeoutMs?: number;
}

interface ApiPlaylistItem {
  snippet?: {
    title?: unknown;
    channelTitle?: unknown;
    resourceId?: { videoId?: unknown };
  };
  contentDetails?: { videoId?: unknown };
  status?: { privacyStatus?: unknown };
}

interface ApiPlaylistPage {
  items?: ApiPlaylistItem[];
  nextPageToken?: string;
  pageInfo?: { totalResults?: number };
}

export function extractYouTubePlaylistId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{6,}$/.test(value)) return value;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const allowedHost =
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtu.be";
    if (!allowedHost || !["http:", "https:"].includes(url.protocol)) return null;

    const playlistId = url.searchParams.get("list");
    return playlistId && /^[A-Za-z0-9_-]{6,}$/.test(playlistId) ? playlistId : null;
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const value = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const allowedHost =
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube-nocookie.com") ||
      host === "youtu.be";
    if (!allowedHost || !["http:", "https:"].includes(url.protocol)) return null;

    const path = url.pathname.split("/").filter(Boolean);
    const candidate =
      host === "youtu.be"
        ? path[0]
        : url.searchParams.get("v") ??
          (["embed", "shorts", "live"].includes(path[0] ?? "") ? path[1] : undefined);
    return candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function isVisibleVideo(value: unknown): value is ApiPlaylistItem {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const item = value as ApiPlaylistItem;
  const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
  if (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return false;
  if (item.status?.privacyStatus === "private") return false;
  const title = typeof item.snippet?.title === "string" ? item.snippet.title.trim().toLowerCase() : "";
  return !PRIVATE_OR_REMOVED_TITLES.has(title);
}

function playlistAuthor(items: ApiPlaylistItem[]): { authorName?: string } {
  const first = items.find((item) => typeof item.snippet?.title === "string")?.snippet;
  return {
    authorName: typeof first?.channelTitle === "string" ? first.channelTitle.trim() : undefined,
  };
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = OEMBED_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchDataApiPage(
  playlistId: string,
  apiKey: string,
  pageToken: string | undefined,
  fetchImpl: typeof fetch,
): Promise<ApiPlaylistPage> {
  const url = new URL(API_BASE);
  url.searchParams.set("part", "snippet,contentDetails,status");
  url.searchParams.set("playlistId", playlistId);
  url.searchParams.set("maxResults", String(API_PAGE_SIZE));
  url.searchParams.set("key", apiKey);
  if (pageToken) url.searchParams.set("pageToken", pageToken);

  let response: Response;
  try {
    response = await fetchWithTimeout(fetchImpl, url, {}, 10_000);
  } catch {
    throw new PlaylistImportError("Falha de conexão ao consultar a playlist.", "network");
  }
  if (!response.ok) {
    throw new PlaylistImportError(
      response.status === 404 || response.status === 403
        ? "Playlist indisponível, privada ou sem autorização para consulta."
        : "A API do YouTube não conseguiu consultar a playlist.",
      "api",
    );
  }
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new PlaylistImportError("A API do YouTube retornou uma resposta inválida.", "api");
  }
  const page = body as Record<string, unknown>;
  return {
    items: Array.isArray(page.items) ? (page.items as ApiPlaylistItem[]) : [],
    nextPageToken: typeof page.nextPageToken === "string" ? page.nextPageToken : undefined,
    pageInfo:
      typeof page.pageInfo === "object" && page.pageInfo !== null
        ? page.pageInfo as ApiPlaylistPage["pageInfo"]
        : undefined,
  };
}

async function fetchDataApiItems(
  playlistId: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  maxItems: number,
): Promise<{ items: ApiPlaylistItem[]; totalResults: number; ignoredCount: number; truncated: boolean }> {
  const items: ApiPlaylistItem[] = [];
  let pageToken: string | undefined;
  let totalResults = 0;
  let ignoredCount = 0;

  do {
    const page = await fetchDataApiPage(playlistId, apiKey, pageToken, fetchImpl);
    if (items.length === 0) {
      const count = page.pageInfo?.totalResults;
      totalResults = typeof count === "number" && Number.isFinite(count) ? count : 0;
    }
    const pageItems = page.items ?? [];
    ignoredCount += pageItems.filter((item) => !isVisibleVideo(item)).length;
    items.push(...pageItems.filter(isVisibleVideo));
    pageToken = page.nextPageToken;
  } while (pageToken && items.length < maxItems);

  const truncated = Boolean(pageToken) || items.length > maxItems;
  if (items.length > maxItems) items.splice(maxItems);
  if (totalResults === 0) totalResults = items.length + ignoredCount;

  return { items, totalResults, ignoredCount, truncated };
}

function getIframePlaylist(playlistId: string): Promise<string[]> {
  if (typeof document === "undefined") {
    return Promise.reject(new PlaylistImportError("O player do YouTube requer um navegador.", "unavailable"));
  }

  return loadYouTubeIframeApi().then(
    (api) =>
      new Promise<string[]>((resolve, reject) => {
        const holder = document.createElement("div");
        holder.setAttribute("aria-hidden", "true");
        holder.style.cssText = "position:fixed;left:-10000px;top:0;width:200px;height:120px;overflow:hidden";
        document.body.appendChild(holder);
        let player: YouTubePlayer | null = null;
        let timer: number | undefined;
        let settled = false;

        const finish = (error?: Error, ids: string[] = []) => {
          if (settled) return;
          settled = true;
          if (timer !== undefined) window.clearTimeout(timer);
          player?.destroy();
          holder.remove();
          if (error) reject(error);
          else resolve(ids);
        };

        timer = window.setTimeout(
          () => finish(new PlaylistImportError("O player não conseguiu carregar a playlist.", "unavailable")),
          IFRAME_TIMEOUT_MS,
        );
        player = new api.Player(holder, {
          width: 200,
          height: 120,
          playerVars: { listType: "playlist", list: playlistId, playsinline: 1 },
          events: {
            onReady: ({ target }) => {
              const poll = (attempt: number) => {
                if (settled) return;
                let ids: string[] = [];
                try {
                  ids = target.getPlaylist?.() ?? [];
                } catch {
                  // The iframe may be ready before it exposes the playlist entries.
                }
                if (ids.length > 0) {
                  finish(undefined, ids.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id)));
                } else if (attempt >= 10) {
                  finish(undefined, []);
                } else {
                  timer = window.setTimeout(() => poll(attempt + 1), 250);
                }
              };
              poll(0);
            },
            onError: () => finish(new PlaylistImportError("Playlist privada, inexistente ou indisponível.", "unavailable")),
          },
        });
      }),
    (error: unknown) =>
      Promise.reject(
        error instanceof Error
          ? new PlaylistImportError(error.message, "network")
          : new PlaylistImportError("Não foi possível carregar o player do YouTube.", "network"),
      ),
  );
}

async function fetchOEmbedTitle(videoId: string, fetchImpl: typeof fetch, timeoutMs = OEMBED_TIMEOUT_MS): Promise<string | null> {
  const url = new URL(OEMBED_BASE);
  url.searchParams.set("url", `https://www.youtube.com/watch?v=${videoId}`);
  url.searchParams.set("format", "json");
  try {
    const response = await fetchWithTimeout(fetchImpl, url, {}, timeoutMs);
    if (!response.ok) return null;
    const body = (await response.json()) as { title?: unknown };
    return typeof body.title === "string" && body.title.trim() ? body.title.trim() : null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const output = new Array<R>(values.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (cursor < values.length) {
        const index = cursor++;
        output[index] = await mapper(values[index], index);
      }
    }),
  );
  return output;
}

export async function importYouTubePlaylist(
  input: string,
  options: PlaylistOptions = {},
): Promise<ImportedPlaylist> {
  const playlistId = extractYouTubePlaylistId(input);
  if (!playlistId) {
    throw new PlaylistImportError(
      "Informe um link válido de playlist do YouTube ou um link de vídeo que contenha list=.",
      "invalid-url",
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const oembedTimeoutMs = Math.max(1, options.oembedTimeoutMs ?? OEMBED_TIMEOUT_MS);
  const maxItems = Math.max(1, Math.min(MAX_PLAYLIST_ITEMS, options.maxItems ?? MAX_PLAYLIST_ITEMS));
  const apiKey = (options.apiKey ?? import.meta.env.VITE_YOUTUBE_API_KEY ?? "").trim();
  let rawItems: ApiPlaylistItem[] = [];
  let ids: string[] = [];
  let totalResults = 0;
  let ignoredCount = 0;
  let truncated = false;
  let source: ImportedPlaylist["source"] = "iframe";
  let apiError: unknown;

  if (apiKey) {
    try {
      const result = await fetchDataApiItems(playlistId, apiKey, fetchImpl, maxItems);
      rawItems = result.items;
      totalResults = result.totalResults;
      ignoredCount = result.ignoredCount;
      truncated = result.truncated;
      source = "data-api";
    } catch (error) {
      apiError = error;
    }
  }

  if (rawItems.length === 0) {
    try {
      ids = await (options.loadIframePlaylist ?? getIframePlaylist)(playlistId);
      ids = ids.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id));
      totalResults = ids.length;
      if (ids.length > maxItems) {
        ids = ids.slice(0, maxItems);
        truncated = true;
      }
      source = "iframe";
    } catch (error) {
      if (apiError && error instanceof PlaylistImportError && error.code === "network") {
        throw new PlaylistImportError(
          "Não foi possível acessar a playlist pela API nem pelo player. Verifique a conexão e se a playlist é pública.",
          "network",
        );
      }
      throw error instanceof PlaylistImportError
        ? error
        : new PlaylistImportError("Não foi possível carregar a playlist do YouTube.", "unavailable");
    }
  }

  if (rawItems.length === 0 && ids.length === 0) {
    throw new PlaylistImportError("A playlist está vazia, privada ou não existe.", "empty");
  }

  const metadata = playlistAuthor(rawItems);
  const videoIds = rawItems.map((item) => String(item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId));
  const normalizedIds = rawItems.length > 0 ? videoIds : ids;
  const titleForVideo = options.titleForVideo ?? fetchOEmbedTitle;
  const titles = await mapWithConcurrency(normalizedIds, OEMBED_CONCURRENCY, async (id, index) => {
    const apiTitle = rawItems[index]?.snippet?.title;
    if (typeof apiTitle === "string" && apiTitle.trim() && !PRIVATE_OR_REMOVED_TITLES.has(apiTitle.trim().toLowerCase())) {
      return apiTitle.trim();
    }
    const title = await titleForVideo(id, fetchImpl, oembedTimeoutMs);
    return title?.trim() || null;
  });
  const titleFallbackCount = titles.filter((title) => title === null).length;
  const lessons: CourseVideoLesson[] = normalizedIds.map((videoId, index) => ({
    id: `youtube-${videoId}`,
    order: index + 1,
    title: titles[index] ?? `Aula ${String(index + 1).padStart(2, "0")} · Vídeo ${videoId}`,
    source: "youtube-playlist",
    videoId,
    playlistId,
    videoUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?playsinline=1&rel=0`,
    authorName: metadata.authorName,
  }));

  return {
    playlistId,
    authorName: metadata.authorName,
    lessons,
    totalResults,
    ignoredCount,
    titleFallbackCount,
    truncated,
    source,
  };
}
