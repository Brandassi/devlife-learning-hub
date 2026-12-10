import { BookOpen, Check, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { paths } from "../../routes";
import {
  addQuestion,
  deleteQuestion,
  getNote,
  getQuestions,
  saveNote,
  toggleQuestionStatus,
  type MeetingQuestion,
} from "../../services/studyNotesService";

const AUTOSAVE_DELAY_MS = 1000;

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export default function StudyNotesView() {
  const [questions, setQuestions] = useState<MeetingQuestion[]>([]);
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [content, setContent] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const dirty = useRef(false);
  const latest = useRef("");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let active = true;

    void getQuestions().then((items) => active && setQuestions(items));
    void getNote().then((note) => {
      if (active) {
        setContent(note.content);
        latest.current = note.content;
        setSavedAt(note.lastUpdated);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);

    if (!dirty.current) {
      return;
    }

    dirty.current = false;
    const note = await saveNote(latest.current);

    setSavedAt(note.lastUpdated);
  }, []);

  // Leaving the page must not lose what was typed in the last second.
  useEffect(() => () => void flush(), [flush]);

  const onNoteChange = (value: string) => {
    setContent(value);
    latest.current = value;
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
  };

  const submitQuestion = async (event: FormEvent) => {
    event.preventDefault();

    if (!title.trim()) {
      return;
    }

    await addQuestion(title, context);
    setQuestions(await getQuestions());
    setTitle("");
    setContext("");
  };

  const toggle = async (id: string) => {
    await toggleQuestionStatus(id);
    setQuestions(await getQuestions());
  };

  const remove = async (id: string) => {
    await deleteQuestion(id);
    setQuestions(await getQuestions());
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
          <p className="page-subtitle">Anote comandos úteis e prepare a pauta das suas reuniões de 1:1. Tudo fica salvo neste navegador.</p>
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
              {pending.map((question) => (
                <li className="question-card" key={question.id}>
                  <h3>{question.title}</h3>
                  {question.context && <p className="question-card__context">{question.context}</p>}
                  {question.originUrl && <Link className="question-card__origin" to={question.originUrl}>Ver origem →</Link>}
                  <div className="question-card__actions">
                    <button type="button" onClick={() => void toggle(question.id)}><Check size={15} aria-hidden="true" /> Marcar como Esclarecido</button>
                    <button type="button" className="question-card__danger" onClick={() => void remove(question.id)} aria-label={`Excluir dúvida: ${question.title}`}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <details className="study-notes-resolved">
            <summary>Esclarecidas ({resolved.length})</summary>
            {resolved.length === 0 ? (
              <p className="study-notes-empty">Nada esclarecido ainda.</p>
            ) : (
              <ul className="study-notes-list">
                {resolved.map((question) => (
                  <li className="question-card question-card--resolved" key={question.id}>
                    <h3>{question.title}</h3>
                    {question.context && <p className="question-card__context">{question.context}</p>}
                  {question.originUrl && <Link className="question-card__origin" to={question.originUrl}>Ver origem →</Link>}
                    <div className="question-card__actions">
                      <button type="button" onClick={() => void toggle(question.id)}><RotateCcw size={15} aria-hidden="true" /> Reabrir</button>
                      <button type="button" className="question-card__danger" onClick={() => void remove(question.id)} aria-label={`Excluir dúvida: ${question.title}`}><Trash2 size={15} aria-hidden="true" /> Excluir</button>
                    </div>
                  </li>
                ))}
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
          <p className="study-notes-saved" aria-live="polite">{savedAt ? `Salvo às ${formatTime(savedAt)}` : "Salvamento automático ativo"}</p>
        </section>
      </div>
    </div>
  );
}
