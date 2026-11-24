import { Award, CheckCircle2, Share2, Sparkles, Trophy, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { notify } from "../../platform/notifications/notify";
import {
  closeCourseCompletedModal,
  isCourseCompletedModalOpen,
  subscribeCourseCompletedModal,
  triggerCourseCompletedCelebration,
} from "../../services/celebrationService";
import { DEFAULT_COURSE_ID, getCourseById } from "../../services/courseService";
import { concepts, knowledgeAreas } from "../../services/generatedData";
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

  const isOpen = open ?? storeOpen;
  const handleClose = onClose ?? closeCourseCompletedModal;

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        handleClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) {
    return null;
  }

  const course = getCourseById(DEFAULT_COURSE_ID);
  const courseTitle = course?.title ?? "Java & Arquitetura Backend";
  const totalLessons = concepts.length;

  async function handleShareAchievement() {
    const shareText = `Concluí 100% da trilha "${courseTitle}" (${totalLessons} aulas e ${knowledgeAreas.length} módulos) na plataforma DevLife Learning Hub!`;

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

  return (
    <div
      className="course-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-completed-modal-title"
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
              <h2 id="course-completed-modal-title" className="card-title" style={{ marginTop: "4px" }}>
                Parabéns! Formação Concluída
              </h2>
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
          <p className="course-completed-modal__lead">
            Você finalizou todas as <strong>{totalLessons} aulas</strong> de{" "}
            <strong>{courseTitle}</strong> e consolidou os fundamentos técnicos em todos os{" "}
            <strong>{knowledgeAreas.length} módulos</strong> da trilha.
          </p>

          <div className="course-completed-modal__section">
            <div className="course-completed-modal__section-head">
              <Award size={16} aria-hidden="true" />
              <span>Módulos dominados ({knowledgeAreas.length})</span>
            </div>

            <ul className="course-completed-modal__modules" aria-label="Módulos dominados">
              {knowledgeAreas.map((area) => (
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
          <Button type="button" variant="primary" size="sm" onClick={handleClose}>
            Fechar e continuar
          </Button>
        </div>
      </div>
    </div>
  );
}
