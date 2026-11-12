import { VideoOff } from "lucide-react";
import { useEffect, useState } from "react";
import type { SyntheticEvent } from "react";
import {
  flushProgress,
  getResumeTime,
  recordVideoProgress,
} from "../../services/progressService";
import { getVideoUrl } from "../../services/videoService";
import type { CourseResource } from "../../types/Resource";
import Card from "../ui/Card";
import { StudySummary, TopicsCovered } from "./ConceptStudyBlocks";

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
  const src = failedId === conceptId ? null : getVideoUrl(conceptId);

  // Whatever was played is already in memory: write it when leaving.
  useEffect(() => flushProgress, [conceptId]);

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
        onPlay={save}
        onTimeUpdate={(event) => {
          // Scrubbing a paused video does not count as watching it.
          if (!event.currentTarget.paused) save(event);
        }}
        onPause={(event) => {
          save(event);
          flushProgress();
        }}
        onEnded={(event) => {
          save(event);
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

      <LocalVideo
        conceptId={conceptId}
        title={
          resource
            ? `${resource.videoTitle} · Aula ${resource.lessonNumber}`
            : title
        }
      />

      {showDetails && resource && (
        <>
          <StudySummary summary={resource.summary} />
          <TopicsCovered topics={resource.topics} />
        </>
      )}
    </Card>
  );
}
