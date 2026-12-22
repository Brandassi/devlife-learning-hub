// The official YouTube IFrame Player API (https://developers.google.com/youtube/iframe_api_reference), loaded on demand:
// nothing of YouTube is requested until a lesson with a YouTube video is opened, and only that lesson's video is created.
// Types are the minimal part of the API this app uses.

export const PlayerState = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

export interface YouTubePlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  getPlayerState(): number;
  getPlaylist?(): string[];
  destroy(): void;
}

export interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data: number;
}

export interface YouTubePlayerOptions {
  videoId?: string;
  host?: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YouTubePlayerEvent) => void;
    onStateChange?: (event: YouTubePlayerEvent) => void;
    onError?: (event: YouTubePlayerEvent) => void;
  };
}

export interface YouTubeApi {
  Player: new (element: HTMLElement, options: YouTubePlayerOptions) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_SRC = "https://www.youtube.com/iframe_api";
const LOAD_TIMEOUT_MS = 15_000;

let loading: Promise<YouTubeApi> | null = null;

export function loadYouTubeIframeApi(): Promise<YouTubeApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Sem navegador."));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    const failed = (reason: string) => {
      loading = null;
      reject(new Error(reason));
    };
    const timer = window.setTimeout(() => failed("O YouTube não respondeu."), LOAD_TIMEOUT_MS);
    const previous = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      previous?.();

      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        failed("O YouTube não carregou o player.");
      }
    };

    const script = document.createElement("script");

    script.src = API_SRC;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      failed("Não foi possível carregar o YouTube (a rede ou uma extensão pode estar bloqueando).");
    };
    document.head.appendChild(script);
  });

  return loading;
}

// What each error code of the player means (https://developers.google.com/youtube/iframe_api_reference#onError).
export function describePlayerError(code: number): string {
  switch (code) {
    case 2:
      return "O endereço do vídeo não é válido.";
    case 5:
      return "O player não conseguiu reproduzir este vídeo.";
    case 100:
      return "O vídeo foi removido ou está privado.";
    case 101:
    case 150:
      return "O dono do vídeo não permite que ele seja exibido aqui.";
    default:
      return "O vídeo não pôde ser exibido.";
  }
}
