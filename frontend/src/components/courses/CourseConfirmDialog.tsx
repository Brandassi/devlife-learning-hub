import { AlertTriangle, X } from "lucide-react";
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import Button from "../ui/Button";

interface CourseConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: "primary" | "danger" | "warning";
  onConfirm: () => void;
  onCancel: () => void;
}

export default function CourseConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = "danger",
  onConfirm,
  onCancel,
}: CourseConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useDialogFocus(dialogRef, onCancel, open);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="course-modal-overlay course-confirm-overlay" role="presentation">
      <div className="course-modal-backdrop" aria-hidden="true" onClick={onCancel} />
      <section
        ref={dialogRef}
        className="course-modal course-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
      >
        <header className="course-modal__header">
          <div className="course-confirm-dialog__head">
            <span className="course-confirm-dialog__icon" aria-hidden="true">
              <AlertTriangle size={20} />
            </span>
            <div>
              <span className="eyebrow">Confirmação</span>
              <h2 id={titleId} className="course-modal__title">
                {title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            className="course-modal__close"
            onClick={onCancel}
            aria-label="Cancelar e fechar"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <p id={descId} className="course-confirm-dialog__body">
          {description}
        </p>

        <div className="course-modal__actions">
          <Button type="button" variant="neutral" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" variant={confirmVariant} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
