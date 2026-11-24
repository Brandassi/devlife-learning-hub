import { useVideoProgress } from "../../hooks/useVideoProgress";
import { notify } from "../../platform/notifications/notify";
import { triggerLessonConfetti } from "../../services/celebrationService";
import { colors } from "../../theme";
import type { ConceptStatus } from "../../types/Concept";
import { COMPLETION_THRESHOLD, conceptStatusMeta } from "../../utils/status";
import { completeLesson } from "../../services/progressService";
import Button from "../ui/Button";
import ProgressBar from "../ui/ProgressBar";
import StatusDot from "../ui/StatusDot";

interface StudyProgressBlockProps {
  conceptId: string;
  // Status known when the page loaded; the live video progress takes over.
  status: ConceptStatus;
  hasVideo: boolean;
}

function getHint(
  status: ConceptStatus,
  watchedPercent: number,
  hasVideo: boolean,
): string {
  if (!hasVideo && status !== "COMPLETED") {
    return "O progresso é acompanhado pelo vídeo da aula, que ainda não está disponível.";
  }

  switch (status) {
    case "COMPLETED":
      return "Concluído com sucesso.";
    case "IN_PROGRESS":
      return `Assistido: ${Math.floor(watchedPercent)}% · conclui em ${COMPLETION_THRESHOLD}%.`;
    default:
      return "Reproduza o vídeo da aula para começar. O progresso é salvo automaticamente.";
  }
}

// Presents the video-driven progress; it owns no progress logic of its own.
export default function StudyProgressBlock({
  conceptId,
  status: initialStatus,
  hasVideo,
}: StudyProgressBlockProps) {
  const progress = useVideoProgress(conceptId);
  const status = progress?.status ?? initialStatus;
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
          {getHint(status, watchedPercent, hasVideo)}
        </p>
      </div>

      {status !== "NOT_STARTED" && (
        <div className="study-progress__bar">
          <ProgressBar value={watchedPercent} label="Aula assistida" />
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
            {status === "IN_PROGRESS"
              ? "Concluir aula"
              : "Marcar como concluída manualmente"}
          </Button>
        </div>
      )}
    </div>
  );
}
