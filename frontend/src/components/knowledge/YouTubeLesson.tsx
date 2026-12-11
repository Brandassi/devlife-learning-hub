import { ExternalLink, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLearningFocus } from "../../hooks/useLearningFocus";
import { flushProgress, getYouTubeCoverage, getYouTubeResume, recordYouTubeCheckpoint } from "../../services/progressService";
import { CoverageTracker } from "../../services/videoCoverage";
import { describePlayerError, loadYouTubeIframeApi, PlayerState } from "../../services/youtubeIframeApi";
import type { YouTubePlayer } from "../../services/youtubeIframeApi";
import { youtubeTrackingEnabled, youtubeWatchUrl } from "../../services/youtubeVideos";

// The official YouTube player (IFrame Player API) with its own controls, for a lesson whose video is on YouTube. Only
// the video of the lesson that is open is created, through the privacy-enhanced host (youtube-nocookie.com).
//
// With the tracking flag OFF (the default) it is only a player: nothing about the viewing is saved or counted. With it ON
// the stretches that play while the player is PLAYING are counted (services/videoCoverage.ts) and saved at checkpoints
// (pause, every few seconds of playing, leaving) as the lesson's progress; the lesson completes at 98% covered.
// If the embed fails, the lesson is never marked as watched: the message and the link to the video are shown instead.

interface YouTubeLessonProps {
  conceptId: string;
  title: string;
  videoId: string;
}

const POLL_MS = 250;
const CHECKPOINT_EVERY_MS = 10_000;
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
    const container = holder.current;

    if (container === null) {
      return undefined;
    }

    const mount = document.createElement("div");

    container.appendChild(mount);

    const tracker = tracking ? new CoverageTracker(getYouTubeCoverage(conceptId, videoId)) : null;
    let player: YouTubePlayer | null = null;
    let disposed = false;
    let pollTimer: number | undefined;
    let lastCheckpoint = Date.now();

    const position = (): number => (player ? player.getCurrentTime() : 0);
    const rate = (): number => (player ? player.getPlaybackRate() : 1);

    const checkpoint = () => {
      if (tracker === null || player === null) {
        return;
      }

      const duration = player.getDuration();

      if (duration > 0) {
        recordYouTubeCheckpoint(conceptId, { videoId, position: position(), duration, coverage: tracker.coverage });
      }

      lastCheckpoint = Date.now();
    };

    const stopPolling = () => {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
        pollTimer = undefined;
      }
    };

    const startPolling = () => {
      stopPolling();
      pollTimer = window.setInterval(() => {
        tracker?.tick(position(), Date.now(), rate());

        if (Date.now() - lastCheckpoint >= CHECKPOINT_EVERY_MS) {
          checkpoint();
        }
      }, POLL_MS);
    };

    // Nothing is being watched any more: the last stretch is counted and the lesson saved.
    const settle = () => {
      stopPolling();
      tracker?.stop(position(), Date.now(), rate());
      checkpoint();
      flushProgress();
    };

    const onHidden = () => {
      if (document.visibilityState === "hidden") {
        settle();
      }
    };

    if (tracker !== null) {
      document.addEventListener("visibilitychange", onHidden);
      window.addEventListener("pagehide", settle);
    }

    loadYouTubeIframeApi()
      .then((api) => {
        if (disposed) {
          return;
        }

        const resume = tracking ? getYouTubeResume(conceptId, videoId) : 0;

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
            onStateChange: ({ data }) => {
              if (tracker === null) {
                return;
              }

              if (data === PlayerState.PLAYING) {
                tracker.play(position(), Date.now());
                focusRef.current.onPlay();
                startPolling();
              } else if (data === PlayerState.PAUSED || data === PlayerState.ENDED || data === PlayerState.BUFFERING) {
                focusRef.current.onPause();
                settle();
              }
            },
            onError: ({ data }) => {
              settle();
              setFailure({ videoId, message: describePlayerError(data) });
            },
          },
        });
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setFailure({ videoId, message: error instanceof Error ? error.message : "O vídeo não pôde ser carregado." });
        }
      });

    return () => {
      disposed = true;

      if (tracker !== null) {
        document.removeEventListener("visibilitychange", onHidden);
        window.removeEventListener("pagehide", settle);
        settle();
        focusRef.current.onPause();
      }

      player?.destroy();
      mount.remove();
    };
  }, [conceptId, videoId, tracking]);

  if (failure?.videoId === videoId) {
    return (
      <div className="learning-video learning-video--poster" role="status">
        <VideoOff size={32} aria-hidden="true" />
        <span>{failure.message}</span>
        <a className="learning-video__fallback" href={youtubeWatchUrl(videoId)} target="_blank" rel="noopener noreferrer">
          Assistir no YouTube
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="learning-video learning-video--embed">
      <div className="learning-video__youtube" ref={holder} role="region" aria-label={`Vídeo da aula: ${title}`} />
    </div>
  );
}
