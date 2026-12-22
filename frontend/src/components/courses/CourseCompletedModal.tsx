import { Award, CheckCircle2, Share2, Sparkles, Trophy, X } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { notify } from "../../platform/notifications/notify";
import {
  closeCourseCompletedModal,
  isCourseCompletedModalOpen,
  subscribeCourseCompletedModal,
  triggerCourseCompletedCelebration,
} from "../../services/celebrationService";
import { getActiveCourse } from "../../services/courseService";
import { concepts, knowledgeAreas } from "../../services/generatedData";
import { paths } from "../../routes";
import Button from "../ui/Button";

export interface CourseCompletedModalProps {
  open?: boolean;
  onClose?: () => void;
}

export default function CourseCompletedModal({ open, onClose }: CourseCompletedModalProps) {
  const storeOpen = useSyncExternalStore(
    subscribeCourseCompletedModal,
    isCourseCompletedModalOpen,
    isCourseCompletedModalOpen,
  );
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const isOpen = open ?? storeOpen;
  const handleClose = onClose ?? closeCourseCompletedModal;

  useDialogFocus(dialogRef, handleClose, isOpen);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  const course = getActiveCourse();
  const courseTitle = course.title;
  const courseModules = course.modules ?? knowledgeAreas;
  const totalLessons = course.lessons?.length ?? (course.lessonsCount || concepts.length);

  async function handleShareAchievement() {
    const shareText = `Concluí 100% da trilha "${courseTitle}" (${totalLessons} aulas e ${courseModules.length} módulos) na plataforma DevLife Learning Hub!`;

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
    } catch {
      // Clipboard API indisponível; prossegue com o feedback visual.
    }

    setSharedFeedback(true);
    triggerCourseCompletedCelebration();
    notify.courseCompletedShared(courseTitle);
  }

  return createPortal(
    <div
      ref={dialogRef}
      className="course-completed-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-completed-modal-title"
      aria-describedby="course-completed-modal-summary"
      tabIndex={-1}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="course-modal course-completed-modal celebrate-pop">
        <div className="course-modal__header">
          <div className="course-completed-modal__hero">
            <span className="course-completed-modal__trophy celebrate-pop" aria-hidden="true">
              <Trophy size={26} strokeWidth={2} />
            </span>
            <div>
              <span className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Sparkles size={13} aria-hidden="true" />
                Trilha 100% Dominada
              </span>
              <h2 id="course-completed-modal-title" className="card-title course-completed-modal__title">
                Parabéns! Trilha concluída
              </h2>
              <p className="course-completed-modal__course-name">{courseTitle}</p>
            </div>
          </div>

          <button
            type="button"
            className="course-modal__close"
            onClick={handleClose}
            aria-label="Fechar modal de comemoração"
          >
            <X size={18} />
          </button>
        </div>

        <div className="course-completed-modal__body">
          <p id="course-completed-modal-summary" className="course-completed-modal__lead">
            Você finalizou todas as <strong>{totalLessons} aulas</strong> de{" "}
            <strong>{courseTitle}</strong> e consolidou os fundamentos técnicos em todos os{" "}
            <strong>{courseModules.length} módulos</strong> da trilha.
          </p>

          <div className="course-completed-modal__section">
            <div className="course-completed-modal__section-head">
              <Award size={16} aria-hidden="true" />
              <span>Módulos dominados ({courseModules.length})</span>
            </div>

            <ul className="course-completed-modal__modules" aria-label="Módulos dominados">
            {courseModules.map((area) => (
                <li key={area.id} className="course-completed-modal__module-item celebrate-pop">
                  <CheckCircle2
                    size={16}
                    strokeWidth={2}
                    className="course-completed-modal__check celebrate-pop"
                    aria-hidden="true"
                  />
                  <span>{area.title}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="course-modal__actions course-completed-modal__actions">
          <Button type="button" variant="neutral" size="sm" onClick={() => void handleShareAchievement()}>
            <Share2 size={15} aria-hidden="true" />
            {sharedFeedback ? "Conquista copiada!" : "Compartilhar conquista"}
          </Button>
          <Button to={paths.analytics} variant="neutral" size="sm" onClick={handleClose}>
            Ver meu progresso
          </Button>
          <Button to={paths.courses} variant="neutral" size="sm" onClick={handleClose}>
            Explorar trilhas
          </Button>
          <Button to={paths.home} variant="neutral" size="sm" onClick={handleClose}>
            Voltar ao início
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={handleClose}>
            Fechar e continuar
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
