import { MessageSquarePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { paths } from "../../routes";
import { saveMeetingDraft, type MeetingDraft } from "../../services/studyNotesBridge";
import { showBridgeToast } from "./bridgeToast";

interface AddToMeetingModalProps {
  draft: MeetingDraft;
  onClose: () => void;
}

const FOCUSABLE = "input, textarea, button:not([disabled])";

export default function AddToMeetingModal({ draft, onClose }: AddToMeetingModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  // Whoever opened the dialog gets the focus back when it closes.
  const openerRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [title, setTitle] = useState(draft.title);
  const [context, setContext] = useState(draft.context);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const opener = openerRef.current;

    titleInputRef.current?.focus();
    titleInputRef.current?.select();

    return () => opener?.focus();
  }, []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!title.trim()) {
      setError("Dê um título para a dúvida.");
      titleInputRef.current?.focus();
      return;
    }

    setSaving(true);

    try {
      await saveMeetingDraft({ title, context, originUrl: draft.originUrl });
      showBridgeToast({ message: "Adicionado à sua Pauta de 1:1!", linkTo: paths.studyNotes, linkLabel: "Ver Diário de Bordo →" });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar a dúvida.");
      setSaving(false);
    }
  };

  // Escape closes; Tab stays inside the dialog. Nothing typed here reaches the page behind it.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();

    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== "Tab") return;

    const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const first = items[0];
    const last = items[items.length - 1];

    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // Portal: the opener can sit inside a transformed card, where a fixed backdrop would not cover the screen.
  return createPortal(
    <div
      className="bridge-1on1-backdrop"
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <div ref={dialogRef} className="bridge-1on1-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <header className="bridge-1on1-modal__header">
          <h2 id={titleId}>Levar para a Pauta de 1:1</h2>
          <button type="button" className="bridge-1on1-modal__close" onClick={onClose} aria-label="Fechar">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <p className="bridge-1on1-modal__lead">Registre a dúvida para conversar com a liderança no próximo 1:1. Ajuste o texto com suas palavras.</p>

        <form className="bridge-1on1-form" onSubmit={(event) => void onSubmit(event)} noValidate>
          <div className="bridge-1on1-form__field">
            <label htmlFor={`${titleId}-title`}>Título</label>
            <input
              id={`${titleId}-title`}
              ref={titleInputRef}
              type="text"
              value={title}
              maxLength={160}
              aria-required="true"
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? `${titleId}-error` : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                setError("");
              }}
            />
            {error ? <p className="bridge-1on1-form__error" id={`${titleId}-error`} role="alert">{error}</p> : null}
          </div>

          <div className="bridge-1on1-form__field">
            <label htmlFor={`${titleId}-context`}>Contexto / Onde travei</label>
            <textarea id={`${titleId}-context`} rows={9} value={context} onChange={(event) => setContext(event.target.value)} />
          </div>

          <div className="bridge-1on1-form__actions">
            <button type="button" className="bridge-1on1-form__cancel" onClick={onClose}>Cancelar</button>
            <button type="submit" className="bridge-1on1-form__submit" disabled={saving}>
              <MessageSquarePlus size={16} aria-hidden="true" />
              Salvar na Pauta de 1:1
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
