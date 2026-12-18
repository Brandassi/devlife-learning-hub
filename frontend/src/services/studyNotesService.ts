export const STUDY_NOTES_STORAGE_KEY = "devlife.study_notes.v1";
export const STUDY_NOTES_DRAFT_STORAGE_KEY = "devlife.study_notes.draft.v1";

export interface MeetingQuestion {
  id: string;
  title: string;
  context: string;
  status: "PENDING" | "RESOLVED";
  createdAt: string;
  // The page the question was raised from (a path inside the app), when it came from one.
  originUrl?: string;
}

export interface StudyNote {
  content: string;
  lastUpdated: string;
}

interface StudyNotesState {
  questions: MeetingQuestion[];
  note: StudyNote;
}

function read(): StudyNotesState {
  try {
    const raw = window.localStorage.getItem(STUDY_NOTES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<StudyNotesState>) : null;

    return {
      questions: Array.isArray(parsed?.questions) ? parsed.questions : [],
      note: {
        content: typeof parsed?.note?.content === "string" ? parsed.note.content : "",
        lastUpdated: typeof parsed?.note?.lastUpdated === "string" ? parsed.note.lastUpdated : "",
      },
    };
  } catch {
    throw new Error("Não foi possível ler o Diário neste navegador.");
  }
}

function write(state: StudyNotesState): void {
  try {
    window.localStorage.setItem(STUDY_NOTES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error("Não foi possível salvar o Diário neste navegador.");
  }
}

let sequence = 0;

function newId(): string {
  sequence += 1;
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);

  return `q-${Date.now().toString(36)}-${sequence}-${random.slice(0, 8)}`;
}

// The functions are async so the page does not change when this moves to the Java backend.
export async function getQuestions(): Promise<MeetingQuestion[]> {
  return read().questions;
}

export async function addQuestion(title: string, context: string): Promise<MeetingQuestion> {
  const cleanTitle = title.trim();

  if (!cleanTitle) {
    throw new Error("O título da dúvida é obrigatório.");
  }

  const state = read();
  const question: MeetingQuestion = {
    id: newId(),
    title: cleanTitle,
    context: context.trim(),
    status: "PENDING",
    createdAt: new Date().toISOString(),
  };

  write({ ...state, questions: [question, ...state.questions] });

  return question;
}

export interface QuestionSource {
  title: string;
  context: string;
  originUrl?: string;
}

const squash = (value: string): string => value.replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");

// Adds a question raised from another page. An identical question that is still PENDING is not added twice:
// clicking "save" again returns the one already there.
export async function addQuestionFromSource(source: QuestionSource): Promise<{ question: MeetingQuestion; created: boolean }> {
  const title = source.title.trim();

  if (!title) {
    throw new Error("O título da dúvida é obrigatório.");
  }

  const state = read();
  const existing = state.questions.find(
    (question) => question.status === "PENDING" && squash(question.title) === squash(title) && squash(question.context) === squash(source.context),
  );

  if (existing) {
    return { question: existing, created: false };
  }

  const question = await addQuestion(title, source.context);
  const origin = source.originUrl?.startsWith("/") && !source.originUrl.startsWith("//") ? source.originUrl : undefined;

  if (!origin) {
    return { question, created: true };
  }

  const withOrigin: MeetingQuestion = { ...question, originUrl: origin };
  const latest = read();

  write({ ...latest, questions: latest.questions.map((item) => (item.id === question.id ? withOrigin : item)) });

  return { question: withOrigin, created: true };
}

export async function toggleQuestionStatus(id: string): Promise<MeetingQuestion | null> {
  const state = read();
  let updated: MeetingQuestion | null = null;
  const questions = state.questions.map((question) => {
    if (question.id !== id) {
      return question;
    }

    updated = { ...question, status: question.status === "PENDING" ? "RESOLVED" : "PENDING" } as MeetingQuestion;

    return updated;
  });

  write({ ...state, questions });

  return updated;
}

export async function deleteQuestion(id: string): Promise<void> {
  const state = read();

  write({ ...state, questions: state.questions.filter((question) => question.id !== id) });
}

export async function getNote(): Promise<StudyNote> {
  return read().note;
}

export async function saveNote(content: string): Promise<StudyNote> {
  const state = read();
  const note: StudyNote = { content, lastUpdated: new Date().toISOString() };

  write({ ...state, note });

  return note;
}

export async function getDraftNote(): Promise<string | null> {
  try {
    return window.localStorage.getItem(STUDY_NOTES_DRAFT_STORAGE_KEY);
  } catch {
    throw new Error("Não foi possível ler o rascunho do Diário neste navegador.");
  }
}

export async function saveDraftNote(content: string): Promise<void> {
  try {
    window.localStorage.setItem(STUDY_NOTES_DRAFT_STORAGE_KEY, content);
  } catch {
    throw new Error("Não foi possível preservar o rascunho do Diário neste navegador.");
  }
}

export async function clearDraftNote(): Promise<void> {
  try {
    window.localStorage.removeItem(STUDY_NOTES_DRAFT_STORAGE_KEY);
  } catch {
    throw new Error("Não foi possível limpar o rascunho anterior do Diário.");
  }
}
