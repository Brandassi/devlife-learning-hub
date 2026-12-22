import { ExternalLink, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLearningFocus } from "../../hooks/useLearningFocus";
import {
  flushProgress,
  getYouTubeCoverage,
  getYouTubeResume,
  recordYouTubeCheckpoint,
  recordYouTubePosition,
} from "../../services/progressService";
import { CoverageTracker } from "../../services/videoCoverage";
import { describePlayerError, loadYouTubeIframeApi, PlayerState } from "../../services/youtubeIframeApi";
import type { YouTubePlayer } from "../../services/youtubeIframeApi";
import { youtubeEmbedUrl, youtubeTrackingEnabled, youtubeWatchUrl } from "../../services/youtubeVideos";

// The official YouTube player (IFrame Player API) with its own controls, for a lesson whose video is on YouTube. Only
// the video of the lesson that is open is created, through the privacy-enhanced host (youtube-nocookie.com).
//
// The playback position is saved for resuming. With the tracking flag OFF (the default), watched stretches are not
// counted. With it ON, stretches that play while PLAYING are counted (services/videoCoverage.ts) and saved as progress.
// If the embed fails, the lesson is never marked as watched: the message and the link to the video are shown instead.

interface YouTubeLessonProps {
  conceptId: string;
  title: string;
  videoId: string;
}

const POLL_MS = 250;
const CHECKPOINT_EVERY_MS = 10_000;
const PLAYER_READY_TIMEOUT_MS = 15_000;
const PRIVACY_HOST = "https://www.youtube-nocookie.com";
export default function YouTubeLesson({ conceptId, title, videoId }: YouTubeLessonProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState<{ videoId: string; message: string } | null>(null);
  const focus = useLearningFocus(conceptId);
  const focusRef = useRef(focus);
  const tracking = youtubeTrackingEnabled();

  useEffect(() => {
    focusRef.current = focus;
  }, [focus]);

  useEffect(() => {
    if (!tracking) {
      return undefined;
    }

    const container = holder.current;

    if (container === null) {
      return undefined;
    }

    const mount = document.createElement("div");

    container.appendChild(mount);

    const tracker = tracking ? new CoverageTracker(getYouTubeCoverage(conceptId, videoId)) : null;
    let player: YouTubePlayer | null = null;
    let playerReady = false;
    let disposed = false;
    let playerFailed = false;
    let pollTimer: number | undefined;
    let playerReadyTimer: number | undefined;
    let lastCheckpoint = Date.now();

    const position = (): number => (player && playerReady ? player.getCurrentTime() : 0);
    const rate = (): number => (player && playerReady ? player.getPlaybackRate() : 1);

    const checkpoint = () => {
      if (player === null || !playerReady) {
        return;
      }

      const duration = player.getDuration();

      if (duration > 0) {
        const currentPosition = position();
        recordYouTubePosition(conceptId, videoId, currentPosition, duration);

        if (tracker !== null) {
          recordYouTubeCheckpoint(conceptId, { videoId, position: currentPosition, duration, coverage: tracker.coverage });
        }
      }

      lastCheckpoint = Date.now();
    };

    const stopPolling = () => {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
        pollTimer = undefined;
      }
    };

    const showFailure = (message: string) => {
      playerFailed = true;
      stopPolling();
      if (playerReadyTimer !== undefined) {
        window.clearTimeout(playerReadyTimer);
        playerReadyTimer = undefined;
      }
      focusRef.current.onPause();
      flushProgress();
      setFailure({ videoId, message });
    };

    const startPolling = () => {
      stopPolling();
      pollTimer = window.setInterval(() => {
        tracker?.tick(position(), Date.now(), rate());

        if (Date.now() - lastCheckpoint >= CHECKPOINT_EVERY_MS) {
          checkpoint();
        }
      }, tracker === null ? CHECKPOINT_EVERY_MS : POLL_MS);
    };

    // Nothing is being watched any more: the last stretch is counted and the lesson saved.
    const settle = () => {
      stopPolling();
      if (!playerReady) {
        return;
      }
      tracker?.stop(position(), Date.now(), rate());
      checkpoint();
      flushProgress();
    };

    const onHidden = () => {
      if (document.visibilityState === "hidden") {
        settle();
      } else if (playerReady && player?.getPlayerState() === PlayerState.PLAYING) {
        tracker?.play(position(), Date.now());
        startPolling();
      }
    };

    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", settle);

    loadYouTubeIframeApi()
      .then((api) => {
        if (disposed) {
          return;
        }

        const resume = getYouTubeResume(conceptId, videoId);

        playerReadyTimer = window.setTimeout(() => {
          if (!disposed) {
            showFailure("O player do YouTube demorou para carregar.");
          }
        }, PLAYER_READY_TIMEOUT_MS);

        player = new api.Player(mount, {
          videoId,
          host: PRIVACY_HOST,
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            rel: 0,
            enablejsapi: 1,
            origin: window.location.origin,
            ...(resume > 0 ? { start: resume } : {}),
          },
          events: {
            onReady: () => {
              playerReady = true;
              if (playerReadyTimer !== undefined) {
                window.clearTimeout(playerReadyTimer);
                playerReadyTimer = undefined;
              }
            },
            onStateChange: ({ data }) => {
              if (data === PlayerState.PLAYING) {
                tracker?.play(position(), Date.now());

                if (tracker !== null) {
                  focusRef.current.onPlay();
                }

                startPolling();
              } else if (data === PlayerState.PAUSED || data === PlayerState.ENDED || data === PlayerState.BUFFERING) {
                if (tracker !== null) {
                  focusRef.current.onPause();
                }

                settle();
              }
            },
            onError: ({ data }) => {
              if (!disposed) {
                showFailure(describePlayerError(data));
              }
            },
          },
        });
      })
      .catch((error: unknown) => {
        if (!disposed) {
          showFailure(error instanceof Error ? error.message : "O vídeo não pôde ser carregado.");
        }
      });

    return () => {
      disposed = true;

      if (playerReadyTimer !== undefined) {
        window.clearTimeout(playerReadyTimer);
      }
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", settle);
      if (playerFailed) {
        stopPolling();
      } else {
        settle();
      }

      if (tracker !== null) {
        focusRef.current.onPause();
      }

      player?.destroy();
      mount.remove();
    };
  }, [conceptId, videoId, tracking]);

  if (failure?.videoId === videoId) {
    return (
      <div className="learning-video learning-video--poster" role="alert">
        <VideoOff size={32} aria-hidden="true" />
        <span>{failure.message}</span>
        <a className="learning-video__fallback" href={youtubeWatchUrl(videoId)} target="_blank" rel="noopener noreferrer">
          Abrir no YouTube
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="learning-video learning-video--embed">
      <div className="learning-video__youtube" ref={holder} role="region" aria-label={`Vídeo da aula: ${title}`}>
        {!tracking && (
          <iframe
            src={youtubeEmbedUrl(videoId)}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        )}
      </div>
      <p className="learning-video__alternative">
        Problemas com o player?{" "}
        <a href={youtubeWatchUrl(videoId)} target="_blank" rel="noopener noreferrer">
          Abrir no YouTube
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </p>
    </div>
  );
}
