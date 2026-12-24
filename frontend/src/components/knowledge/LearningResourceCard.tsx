import { CheckCircle2, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { notify } from "../../platform/notifications/notify";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  completeLesson,
  flushProgress,
  getResumeTime,
  recordVideoProgress,
  startLesson,
} from "../../services/progressService";
import { useLearningFocus } from "../../hooks/useLearningFocus";
import { useVideoProgress } from "../../hooks/useVideoProgress";
import { getLessonVideo, getVideoUrl, isYouTubeEmbedUrl } from "../../services/videoService";
import type { CourseResource } from "../../types/Resource";
import Button from "../ui/Button";
import Card from "../ui/Card";
import { StudySummary, TopicsCovered } from "./ConceptStudyBlocks";
import YouTubeLesson from "./YouTubeLesson";

interface LearningResourceCardProps {
  conceptId: string;
  title: string;
  resource?: CourseResource | null;
  // Summary and topics can be rendered by the page as their own sections.
  showDetails?: boolean;
}

function LocalVideo({
  conceptId,
  title,
}: {
  conceptId: string;
  title: string;
}) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const lastTimeUpdateAt = useRef<number | null>(null);
  const src = failedId === conceptId ? null : getVideoUrl(conceptId);
  const focus = useLearningFocus(conceptId);
  const videoProgress = useVideoProgress(conceptId);
  const isCompleted = videoProgress?.status === "COMPLETED";

  const handleCompleteLesson = () => {
    completeLesson(conceptId);
    flushProgress();
    triggerLessonConfetti();
    notify.lessonCompleted(title);
  };

  // Whatever was played is already in memory: write it when leaving.
  useEffect(() => flushProgress, [conceptId]);
  useEffect(() => {
    lastTimeUpdateAt.current = null;
  }, [conceptId]);

  const save = ({ currentTarget: video }: SyntheticEvent<HTMLVideoElement>) =>
    recordVideoProgress(conceptId, video.currentTime, video.duration);

  if (!src) {
    return (
      <div className="learning-video learning-video--poster" role="status">
        <VideoOff size={32} aria-hidden="true" />
        <span>Vídeo ainda não disponível.</span>
      </div>
    );
  }

  if (isYouTubeEmbedUrl(src)) {
    return (
      <div className="learning-video learning-video--embed">
        <iframe
          key={conceptId}
          src={src}
          title={title}
          className="learning-video__iframe"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          onLoad={() => {
            startLesson(conceptId);
          }}
        />
        <div className="learning-video__embed-bar">
          <span className="field__hint">Player YouTube embutido</span>
          {isCompleted ? (
            <span className="chip celebrate-pop" style={{ color: "var(--success)" }}>
              <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" />
              Aula concluída
            </span>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="neutral"
              onClick={handleCompleteLesson}
            >
              <CheckCircle2 size={14} strokeWidth={1.8} aria-hidden="true" />
              Marcar aula como concluída
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="learning-video">
      <video
        key={conceptId}
        src={src}
        aria-label={title}
        controls
        preload="metadata"
        playsInline
        onLoadedMetadata={({ currentTarget: video }) => {
          video.currentTime = getResumeTime(conceptId, video.duration);
        }}
        onPlay={(event) => {
          save(event);
          focus?.onPlay();
        }}
        onTimeUpdate={(event) => {
          // Scrubbing a paused video does not count as watching it.
          if (event.currentTarget.paused) return;

          const now = Date.now();

          if (
            lastTimeUpdateAt.current === null ||
            now - lastTimeUpdateAt.current >= 1000
          ) {
            lastTimeUpdateAt.current = now;
            save(event);
          }
        }}
        onSeeked={save}
        onPause={(event) => {
          save(event);
          focus?.onPause();
          flushProgress();
        }}
        onEnded={(event) => {
          save(event);
          focus?.onPause();
          flushProgress();
        }}
        onError={() => setFailedId(conceptId)}
      />
    </div>
  );
}

export default function LearningResourceCard({
  resource,
  conceptId,
  title,
  showDetails = true,
}: LearningResourceCardProps) {
  const lesson = getLessonVideo(conceptId);
  const videoTitle = resource ? `${resource.videoTitle} · Aula ${resource.lessonNumber}` : title;

  return (
    <Card>
      <div className="learning-resource__header">
        <div>
          <span className="eyebrow">
            {resource ? `Aula ${resource.lessonNumber}` : "Videoaula"}
          </span>
          <h2 className="card-title" style={{ marginTop: "4px" }}>
            {resource?.videoTitle ?? title}
          </h2>
        </div>

        {resource?.duration && <span className="chip">{resource.duration}</span>}
      </div>

      {lesson?.kind === "youtube" ? (
        <YouTubeLesson key={conceptId} conceptId={conceptId} title={videoTitle} videoId={lesson.videoId} />
      ) : (
        <LocalVideo conceptId={conceptId} title={videoTitle} />
      )}

      {showDetails && resource && (
        <>
          <StudySummary summary={resource.summary} />
          <TopicsCovered topics={resource.topics} />
        </>
      )}
    </Card>
  );
}
