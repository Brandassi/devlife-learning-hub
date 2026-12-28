import { BookOpen, Check, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { getPlatformSession } from "../../platform/identity/session";
import { paths } from "../../routes";
import { resolveQuestionOriginUrl } from "../../services/studyNotesBridge";
import {
  STUDY_NOTES_STORAGE_KEY,
  addQuestion,
  clearDraftNote,
  deleteQuestion,
  getDraftNote,
  getNote,
  getQuestions,
  saveNote,
  saveDraftNote,
  toggleQuestionStatus,
  type MeetingQuestion,
} from "../../services/studyNotesService";

const AUTOSAVE_DELAY_MS = 1000;
const DESTRUCTIVE_CONFIRM_COOLDOWN_MS = 450;

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function StudyNotesView() {
  const [questions, setQuestions] = useState<MeetingQuestion[]>([]);
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [content, setContent] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const [saveState, setSaveState] = useState<"loading" | "saving" | "saved" | "error" | "conflict">("loading");
  const [remoteContent, setRemoteContent] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteQuestionArmed, setDeleteQuestionArmed] = useState(false);
  const [confirmClearNote, setConfirmClearNote] = useState(false);
  const [clearNoteArmed, setClearNoteArmed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const dirty = useRef(false);
  const editVersion = useRef(0);
  const latest = useRef("");
  const remoteContentRef = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const deleteCooldownTimer = useRef<number | undefined>(undefined);
  const deleteArmedAt = useRef(0);
  const clearNoteCooldownTimer = useRef<number | undefined>(undefined);
  const clearNoteArmedAt = useRef(0);

  useEffect(() => {
    let active = true;
    const startingEditVersion = editVersion.current;

    void getQuestions()
      .then((items) => active && setQuestions(items))
      .catch(() => active && setAnnouncement("Não foi possível carregar as dúvidas do Diário."));
    void Promise.all([getNote(), getDraftNote()]).then(([note, draft]) => {
      if (active && editVersion.current === startingEditVersion) {
        const contentToShow = draft ?? note.content;
        setContent(contentToShow);
        latest.current = contentToShow;
        setSavedAt(note.lastUpdated);
        if (draft !== null) {
          dirty.current = true;
          remoteContentRef.current = note.content;
          setRemoteContent(note.content);
          setSaveState("conflict");
        } else {
          setSaveState("saved");
        }
      }
    }).catch(() => {
      if (active && editVersion.current === startingEditVersion) {
        setSaveState("error");
        setAnnouncement("Não foi possível carregar as anotações ou o rascunho do Diário.");
      }
    });

    const onStorage = (event: StorageEvent) => {
      if (event.key !== STUDY_NOTES_STORAGE_KEY && event.key !== null) return;

      void getQuestions()
        .then((items) => active && setQuestions(items))
        .catch(() => active && setAnnouncement("Não foi possível atualizar as dúvidas deste navegador."));
      void getNote().then((note) => {
        if (!active || note.content === latest.current) return;

        if (dirty.current) {
          remoteContentRef.current = note.content;
          setRemoteContent(note.content);
          void saveDraftNote(latest.current)
            .then(() => setSaveState("conflict"))
            .catch(() => {
              if (remoteContentRef.current !== null) setSaveState("error");
            }).catch(() => {
              if (active) setSaveState("error");
            });
          window.clearTimeout(timer.current);
          timer.current = undefined;
          return;
        }

        latest.current = note.content;
        setContent(note.content);
        setSavedAt(note.lastUpdated);
        setSaveState("saved");
      });
    };

    window.addEventListener("storage", onStorage);

    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);

    if (!dirty.current) {
      return;
    }

    if (remoteContentRef.current !== null) {
      try {
        await saveDraftNote(latest.current);
        setSaveState("conflict");
      } catch {
        setSaveState("error");
      }
      return;
    }

    try {
      const note = await saveNote(latest.current);
      await clearDraftNote();
      dirty.current = false;
      setSavedAt(note.lastUpdated);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, []);

  useEffect(() => {
    const flushOnPageExit = () => {
      if (getPlatformSession().authentication === "none") return;
      void flush();
    };
    window.addEventListener("pagehide", flushOnPageExit);
    window.addEventListener("beforeunload", flushOnPageExit);

    return () => {
      window.clearTimeout(deleteCooldownTimer.current);
      window.clearTimeout(clearNoteCooldownTimer.current);
      window.removeEventListener("pagehide", flushOnPageExit);
      window.removeEventListener("beforeunload", flushOnPageExit);
      if (getPlatformSession().authentication !== "none") {
        void flush();
      }
    };
  }, [flush]);

  const onNoteChange = (value: string) => {
    editVersion.current += 1;
    setContent(value);
    latest.current = value;
    dirty.current = true;
    setSaveState(remoteContentRef.current === null ? "saving" : "conflict");
    if (remoteContentRef.current !== null) {
      void saveDraftNote(value).catch(() => {
        if (remoteContentRef.current !== null) setSaveState("error");
      });
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (remoteContentRef.current !== null) {
        setSaveState("conflict");
        return;
      }

      void flush();
    }, AUTOSAVE_DELAY_MS);
  };

  const submitQuestion = async (event: FormEvent) => {
    event.preventDefault();

    if (!title.trim()) {
      return;
    }

    try {
      await addQuestion(title, context);
      setQuestions(await getQuestions());
      setTitle("");
      setContext("");
      setAnnouncement("Dúvida adicionada ao Diário neste navegador.");
    } catch {
      setAnnouncement("Não foi possível salvar a dúvida neste navegador.");
    }
  };

  const toggle = async (id: string) => {
    try {
      await toggleQuestionStatus(id);
      setQuestions(await getQuestions());
      setAnnouncement("Status da dúvida atualizado.");
    } catch {
      setAnnouncement("Não foi possível atualizar a dúvida neste navegador.");
    }
  };

  const cancelDeleteQuestion = () => {
    window.clearTimeout(deleteCooldownTimer.current);
    deleteCooldownTimer.current = undefined;
    deleteArmedAt.current = 0;
    setDeleteQuestionArmed(false);
    setPendingDeleteId(null);
  };

  const requestDeleteQuestion = (id: string) => {
    window.clearTimeout(deleteCooldownTimer.current);
    setDeleteQuestionArmed(false);
    deleteArmedAt.current = Date.now() + DESTRUCTIVE_CONFIRM_COOLDOWN_MS;
    setPendingDeleteId(id);
    deleteCooldownTimer.current = window.setTimeout(() => {
      deleteCooldownTimer.current = undefined;
      setDeleteQuestionArmed(true);
    }, DESTRUCTIVE_CONFIRM_COOLDOWN_MS);
  };

  const remove = async (id: string) => {
    if (pendingDeleteId !== id || !deleteQuestionArmed || Date.now() < deleteArmedAt.current) {
      return;
    }
    try {
      await deleteQuestion(id);
      setQuestions(await getQuestions());
      cancelDeleteQuestion();
      setAnnouncement("Dúvida excluída do Diário.");
    } catch {
      setAnnouncement("Não foi possível excluir a dúvida neste navegador.");
    }
  };

  const cancelClearQuickNote = () => {
    window.clearTimeout(clearNoteCooldownTimer.current);
    clearNoteCooldownTimer.current = undefined;
    clearNoteArmedAt.current = 0;
    setClearNoteArmed(false);
    setConfirmClearNote(false);
  };

  const requestClearQuickNote = () => {
    window.clearTimeout(clearNoteCooldownTimer.current);
    setClearNoteArmed(false);
    clearNoteArmedAt.current = Date.now() + DESTRUCTIVE_CONFIRM_COOLDOWN_MS;
    setConfirmClearNote(true);
    clearNoteCooldownTimer.current = window.setTimeout(() => {
      clearNoteCooldownTimer.current = undefined;
      setClearNoteArmed(true);
    }, DESTRUCTIVE_CONFIRM_COOLDOWN_MS);
  };

  const confirmClearQuickNote = async () => {
    if (!confirmClearNote || !clearNoteArmed || Date.now() < clearNoteArmedAt.current) {
      return;
    }
    window.clearTimeout(timer.current);
    timer.current = undefined;
    try {
      const saved = await saveNote("");
      await clearDraftNote();
      editVersion.current += 1;
      dirty.current = false;
      remoteContentRef.current = null;
      latest.current = "";
      setContent("");
      setRemoteContent(null);
      setSavedAt(saved.lastUpdated);
      setSaveState("saved");
      cancelClearQuickNote();
      setAnnouncement("Anotações rápidas limpas neste navegador.");
    } catch {
      setSaveState("error");
      cancelClearQuickNote();
    }
  };

  const keepLocalNote = async () => {
    remoteContentRef.current = null;
    setRemoteContent(null);
    await flush();
    if (dirty.current) {
      remoteContentRef.current = remoteContent;
      setRemoteContent(remoteContent);
      setSaveState("conflict");
    }
  };

  const applyRemoteNote = async () => {
    if (remoteContent === null) return;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    try {
      await clearDraftNote();
    } catch {
      setSaveState("error");
      return;
    }

    remoteContentRef.current = null;
    dirty.current = false;
    latest.current = remoteContent;
    setContent(remoteContent);
    setRemoteContent(null);
    setSaveState("saved");
  };

  const pending = questions.filter((question) => question.status === "PENDING");
  const resolved = questions.filter((question) => question.status === "RESOLVED");

  return (
    <div className="study-notes-page">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Diário de Bordo", to: paths.studyNotes }]} />
      <header className="study-notes-hero">
        <div className="study-notes-hero__icon" aria-hidden="true"><BookOpen size={24} /></div>
        <div>
          <h1 className="page-title">Diário de Bordo</h1>
          <p className="page-subtitle">Anote comandos úteis e prepare a pauta das suas reuniões de 1:1. A pauta e as anotações ficam neste navegador; não são sincronizadas com sua conta.</p>
        </div>
      </header>

      <div className="study-notes-layout">
        <section className="study-notes-col" aria-labelledby="study-notes-questions">
          <h2 id="study-notes-questions">Pauta de 1:1 — Dúvidas Técnicas</h2>

          <form className="study-notes-form" onSubmit={(event) => void submitQuestion(event)}>
            <label>
              <span>Título da dúvida</span>
              <input type="text" value={title} maxLength={140} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Quando usar Retry no Gateway?" />
            </label>
            <label>
              <span>Contexto / Onde travei</span>
              <textarea rows={3} value={context} onChange={(event) => setContext(event.target.value)} placeholder="Descreva o que você tentou e onde parou." />
            </label>
            <button type="submit" className="study-notes-primary" disabled={!title.trim()}>Adicionar à Pauta</button>
          </form>

          {pending.length === 0 ? (
            <p className="study-notes-empty">Nenhuma dúvida pendente. Registre o que travar durante o estudo.</p>
          ) : (
            <ul className="study-notes-list">
              {pending.map((question) => {
                const originHref = resolveQuestionOriginUrl(question);
                return (
                <li className="question-card" key={question.id}>
                  <h3>{question.title}</h3>
                  {question.context && <p className="question-card__context">{question.context}</p>}
                  {originHref && <Link className="question-card__origin" to={originHref}>Ver origem →</Link>}
                  <div className="question-card__actions">
                    <button type="button" onClick={() => void toggle(question.id)}><Check size={15} aria-hidden="true" /> Marcar como Esclarecido</button>
                    <button type="button" className="question-card__danger" onClick={() => requestDeleteQuestion(question.id)} aria-label={`Excluir dúvida: ${question.title}`}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                  </div>
                  {pendingDeleteId === question.id && (
                    <div className="study-notes-confirm study-notes-confirm--spaced" role="group" aria-label={`Confirmar exclusão de ${question.title}`}>
                      <p>Excluir esta dúvida do Diário?</p>
                      <button type="button" onClick={cancelDeleteQuestion}>Cancelar</button>
                      <button type="button" className="study-notes-confirm__danger" disabled={!deleteQuestionArmed} onClick={() => void remove(question.id)}>Confirmar exclusão</button>
                    </div>
                  )}
                </li>
                );
              })}
            </ul>
          )}

          <details className="study-notes-resolved">
            <summary>Esclarecidas ({resolved.length})</summary>
            {resolved.length === 0 ? (
              <p className="study-notes-empty">Nada esclarecido ainda.</p>
            ) : (
              <ul className="study-notes-list">
                {resolved.map((question) => {
                  const originHref = resolveQuestionOriginUrl(question);
                  return (
                  <li className="question-card question-card--resolved" key={question.id}>
                    <h3>{question.title}</h3>
                    {question.context && <p className="question-card__context">{question.context}</p>}
                    {originHref && <Link className="question-card__origin" to={originHref}>Ver origem →</Link>}
                    <div className="question-card__actions">
                      <button type="button" onClick={() => void toggle(question.id)}><RotateCcw size={15} aria-hidden="true" /> Reabrir</button>
                      <button type="button" className="question-card__danger" onClick={() => requestDeleteQuestion(question.id)} aria-label={`Excluir dúvida: ${question.title}`}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                    </div>
                    {pendingDeleteId === question.id && (
                      <div className="study-notes-confirm study-notes-confirm--spaced" role="group" aria-label={`Confirmar exclusão de ${question.title}`}>
                        <p>Excluir esta dúvida do Diário?</p>
                        <button type="button" onClick={cancelDeleteQuestion}>Cancelar</button>
                        <button type="button" className="study-notes-confirm__danger" disabled={!deleteQuestionArmed} onClick={() => void remove(question.id)}>Confirmar exclusão</button>
                      </div>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}
          </details>
        </section>

        <section className="study-notes-col" aria-labelledby="study-notes-quick">
          <h2 id="study-notes-quick">Anotações Rápidas & Comandos</h2>
          <textarea
            className="notes-textarea"
            value={content}
            onChange={(event) => onNoteChange(event.target.value)}
            onBlur={() => void flush()}
            placeholder={"Comandos, atalhos e descobertas...\nEx.: kubectl -n devlife logs deploy/devlife-backend"}
            aria-label="Anotações rápidas e comandos"
            spellCheck={false}
          />
          {content !== "" && (
            !confirmClearNote ? (
              <div className="study-notes-quick-actions">
                <button
                  type="button"
                  className="question-card__danger study-notes-clear-trigger"
                  onClick={requestClearQuickNote}
                >
                  <Trash2 size={15} aria-hidden="true" /> Limpar notas
                </button>
              </div>
            ) : (
              <div
                className="study-notes-confirm study-notes-confirm--spaced"
                role="group"
                aria-label="Confirmar limpeza das anotações rápidas"
              >
                <p>Apagar as anotações rápidas deste navegador?</p>
                <button type="button" onClick={cancelClearQuickNote}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="study-notes-confirm__danger"
                  disabled={!clearNoteArmed}
                  onClick={() => void confirmClearQuickNote()}
                >
                  Confirmar limpeza
                </button>
              </div>
            )
          )}
          <p className="study-notes-saved" role="status" aria-live="polite">
            {saveState === "loading" && "Carregando anotações…"}
            {saveState === "saving" && "Salvando neste navegador…"}
            {saveState === "saved" && (savedAt ? `Salvo neste navegador às ${formatTime(savedAt)}` : "Salvo neste navegador.")}
            {saveState === "error" && "Não foi possível salvar neste navegador. O texto continua nesta tela; tente novamente."}
            {saveState === "conflict" && "Outra aba atualizou estas anotações. Escolha qual versão manter."}
          </p>
          {remoteContent !== null && (
            <div className="study-notes-conflict" role="status">
              <p>Seu texto atual foi preservado; uma versão diferente chegou de outra aba.</p>
              <button type="button" onClick={() => void keepLocalNote()}>Manter esta versão</button>
              <button type="button" onClick={() => void applyRemoteNote()}>Usar a versão da outra aba</button>
            </div>
          )}
          <p className="study-notes-local-only">O Diário é salvo somente neste navegador e não sincroniza com sua conta.</p>
        </section>
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
    </div>
  );
}
