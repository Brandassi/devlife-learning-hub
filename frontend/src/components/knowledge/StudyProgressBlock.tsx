import { useVideoProgress } from "../../hooks/useVideoProgress";
import { notify } from "../../platform/notifications/notify";
import { triggerLessonConfetti } from "../../services/celebrationService";
import { getLessonProgressMode } from "../../services/videoService";
import { colors } from "../../theme";
import type { ConceptStatus } from "../../types/Concept";
import { conceptStatusMeta } from "../../utils/status";
import { completeLesson } from "../../services/progressService";
import { getStudyProgressHint } from "./studyProgressText";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import StatusDot from "../ui/StatusDot";

interface StudyProgressBlockProps {
  conceptId: string;
  // Status known when the page loaded; the live video progress takes over.
  status: ConceptStatus;
  hasVideo: boolean;
}

// Presents the video-driven progress; it owns no progress logic of its own.
export default function StudyProgressBlock({
  conceptId,
  status: initialStatus,
  hasVideo,
}: StudyProgressBlockProps) {
  const progress = useVideoProgress(conceptId);
  const status = progress?.status ?? initialStatus;
  const mode = getLessonProgressMode(conceptId);
  const watchedPercent =
    progress?.watchedPercent ?? (status === "COMPLETED" ? 100 : 0);
  const { label, color } = conceptStatusMeta[status];

  return (
    <div className="study-progress">
      <div className="study-progress__summary">
        <span className="eyebrow">Situação atual</span>

        <p aria-live="polite" className="study-progress__status">
          <StatusDot status={status} />
          <span
            className={status === "COMPLETED" ? "celebrate-pop" : undefined}
            style={{ color }}
          >
            {label}
          </span>
        </p>

        <p
          className="study-progress__hint"
          style={{ color: colors.textSecondary }}
        >
          {getStudyProgressHint(status, watchedPercent, hasVideo, mode)}
        </p>
      </div>

      {status !== "NOT_STARTED" && mode !== "manual" && (
        <div className="study-progress__bar">
          <ProgressBar
            value={watchedPercent}
            label={mode === "coverage" ? "Cobertura assistida" : "Posição do vídeo"}
          />
        </div>
      )}

      {status !== "COMPLETED" && (
        <div style={{ marginTop: "14px" }}>
          <Button
            size="sm"
            variant="neutral"
            onClick={() => {
              completeLesson(conceptId);
              triggerLessonConfetti();
              notify.lessonCompleted();
            }}
          >
            {mode !== "manual" && status === "IN_PROGRESS"
              ? "Concluir aula"
              : "Marcar como concluída manualmente"}
          </Button>
        </div>
      )}
    </div>
  );
}
