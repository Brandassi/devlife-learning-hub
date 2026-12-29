import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Clock3,
  Library,
  MessageSquareReply,
  NotebookPen,
  RotateCcw,
  Route,
  Send,
  Target,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import MetroMapPreview from "../../components/graph/MetroMapPreview";
import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { reportUserFailure } from "../../platform/auth/userService";
import {
  ackFeedback,
  getManagerFeedback,
  replyFeedback,
  type ManagerFeedbackRecord,
} from "../../services/managerService";
import { paths } from "../../routes";
import { fullName } from "../../platform/identity/identity";
import {
  getConcepts,
  getKnowledgeAreas,
} from "../../services/knowledgeService";
import { getCorporateAnalytics } from "../../services/corporateAnalyticsService";
import { getVideoProgress, startLesson } from "../../services/progressService";
import { getExerciseCountByConceptId } from "../../services/exerciseCatalogIndex";
import { getResourceByConceptId } from "../../services/resourceService";
import type { Concept } from "../../types/Concept";
import { getActiveLesson } from "../../utils/learningPath";

function formatFocusTime(seconds: number | undefined): string {
  if (seconds === undefined) return "—";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return minutes > 0 ? `${minutes} min` : `${seconds} s`;
  }

  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

function LessonRow({
  concept,
  areaTitle,
  position,
}: {
  concept: Concept;
  areaTitle: string;
  position: number;
}) {
  const resource = getResourceByConceptId(concept.id);

  return (
    <Link
      className="home-lesson-row"
      to={paths.concept(concept.id)}
      onClick={() => {
        if (concept.status === "NOT_STARTED") startLesson(concept.id);
      }}
    >
      <span className="home-lesson-row__number" aria-hidden="true">
        {String(position).padStart(2, "0")}
      </span>
      <span className="home-lesson-row__body">
        <strong>{concept.title}</strong>
        <span>
          {areaTitle}
          {resource ? ` · ${resource.duration}` : ""}
        </span>
      </span>
      <ArrowRight size={17} aria-hidden="true" />
    </Link>
  );
}

function describeHomeLoadError(error: unknown): string {
  if (error instanceof Error && error.message.includes("ainda não possui aulas")) {
    return error.message;
  }

  return "Não foi possível carregar os módulos e aulas do curso ativo. Tente novamente ou escolha outra formação.";
}

function HomeSkeleton({ courseTitle }: { courseTitle: string }) {
  return (
    <div className="home-skeleton" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">
        Carregando módulos e próximas aulas de {courseTitle}…
      </span>
      <div className="home-skeleton__hero" aria-hidden="true">
        <div className="home-skeleton__hero-main">
          <span className="home-skeleton__bar home-skeleton__bar--sm" />
          <span className="home-skeleton__bar home-skeleton__bar--pill" />
          <span className="home-skeleton__bar home-skeleton__bar--lg" />
          <span className="home-skeleton__bar home-skeleton__bar--md" />
          <span className="home-skeleton__bar home-skeleton__bar--cta" />
        </div>
        <div className="home-skeleton__hero-side">
          <span className="home-skeleton__bar home-skeleton__bar--sm" />
          <span className="home-skeleton__bar home-skeleton__bar--xl" />
          <span className="home-skeleton__bar home-skeleton__bar--track" />
          <span className="home-skeleton__bar home-skeleton__bar--md" />
        </div>
      </div>

      <div className="home-skeleton__toolkit" aria-hidden="true">
        <span className="home-skeleton__card" />
        <span className="home-skeleton__card" />
        <span className="home-skeleton__card" />
      </div>

      <div className="home-skeleton__areas" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className="home-skeleton__area" />
        ))}
      </div>

      <div className="home-skeleton__feature" aria-hidden="true">
        <span className="home-skeleton__panel" />
        <span className="home-skeleton__panel" />
      </div>
    </div>
  );
}

export default function Home() {
  const activeCourse = useActiveCourse();
  const {
    data: knowledgeAreas,
    loading: areasLoading,
    error: areasError,
    reload: reloadAreas,
  } = useAsyncData(getKnowledgeAreas, activeCourse.id);
  const {
    data: path,
    loading: pathLoading,
    error: pathError,
    reload: reloadPath,
  } = useAsyncData(getConcepts, activeCourse.id);
  const {
    data: analytics,
    error: analyticsError,
    reload: reloadAnalytics,
  } = useAsyncData(getCorporateAnalytics, activeCourse.id);
  const { session } = useAuth();
  const canLoadFeedback = Boolean(
    session.userId && session.userId !== "anonymous" && session.authentication !== "local",
  );
  const [feedbackState, setFeedbackState] = useState<{
    userId: string;
    record: ManagerFeedbackRecord | null;
  } | null>(null);
  const managerFeedback =
    canLoadFeedback && feedbackState?.userId === session.userId
      ? feedbackState.record
      : null;
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [busyFeedback, setBusyFeedback] = useState(false);
  const [cardCollapsed, setCardCollapsed] = useState(false);

  useEffect(() => {
    // The local mode has no server to hold a manager's feedback.
    if (!canLoadFeedback || !session.userId) {
      return;
    }

    const targetUserId = session.userId;
    let active = true;
    getManagerFeedback(targetUserId)
      .then((fb) => {
        if (active) {
          setFeedbackState({ userId: targetUserId, record: fb });
          setReplyText(fb?.studentReply ?? "");
        }
      })
      .catch((error: unknown) => {
        console.warn("[devlife] Não foi possível carregar o direcionamento da liderança:", error);
        if (active) {
          setFeedbackState({ userId: targetUserId, record: null });
        }
      });

    return () => {
      active = false;
    };
  }, [canLoadFeedback, session.userId]);

  async function handleAckFeedback() {
    if (!managerFeedback || !session.userId || busyFeedback) {
      return;
    }
    setBusyFeedback(true);
    try {
      const updated = await ackFeedback(managerFeedback.id);
      setFeedbackState({ userId: session.userId, record: updated });
    } catch (error) {
      reportUserFailure(error);
    } finally {
      setBusyFeedback(false);
    }
  }

  async function handleSendReply(event: FormEvent) {
    event.preventDefault();
    if (!managerFeedback || !session.userId || !replyText.trim() || busyFeedback) {
      return;
    }
    setBusyFeedback(true);
    try {
      const updated = await replyFeedback(managerFeedback.id, replyText.trim());
      setFeedbackState({ userId: session.userId, record: updated });
      setReplyOpen(false);
    } catch (error) {
      reportUserFailure(error);
    } finally {
      setBusyFeedback(false);
    }
  }

  const loadError = areasError ?? pathError;

  function handleRetryHomeLoad() {
    reloadAreas();
    reloadPath();
    reloadAnalytics();
  }

  const header = (
    <header className="home-executive__header">
      <div className="home-executive__title-group">
        <span className="home-eyebrow">{activeCourse.title}</span>
        <h1 className="page-title">Início</h1>
      </div>
      <Link className="home-course-switch" to={paths.courses}>
        <Library size={16} aria-hidden="true" />
        <span>Ver formações</span>
      </Link>
    </header>
  );

  if (loadError) {
    return (
      <section className="home-executive">
        {header}
        <Card className="home-panel home-error-card">
          <div className="home-error-state" role="alert">
            <span className="home-error-state__icon" aria-hidden="true">
              <AlertCircle size={22} />
            </span>
            <div className="home-error-state__body">
              <h2>Não foi possível abrir os dados da trilha</h2>
              <p>{describeHomeLoadError(loadError)}</p>
            </div>
            <div className="home-error-state__actions">
              <Button type="button" variant="primary" size="sm" onClick={handleRetryHomeLoad}>
                <RotateCcw size={15} aria-hidden="true" />
                Tentar novamente
              </Button>
              <Button to={paths.courses} variant="neutral" size="sm">
                Escolher curso
              </Button>
            </div>
          </div>
        </Card>
      </section>
    );
  }

  if (areasLoading || pathLoading || !knowledgeAreas || !path) {
    return (
      <section className="home-executive" aria-busy="true">
        {header}
        <HomeSkeleton courseTitle={activeCourse.title} />
      </section>
    );
  }

  const activeLesson = getActiveLesson(path);
  const currentIndex = activeLesson
    ? path.findIndex((concept) => concept.id === activeLesson.id)
    : -1;
  const areaById = new Map(knowledgeAreas.map((area) => [area.id, area.title]));
  const nextLessons =
    currentIndex < 0
      ? []
      : path
          .slice(currentIndex + 1, currentIndex + 5)
          .map((concept, index) => ({
            concept,
            position: currentIndex + index + 2,
          }))
  const recentlyCompleted = path
    .map((concept, index) => ({
      concept,
      index,
      completedAt: getVideoProgress(concept.id)?.completedAt ?? null,
    }))
    .filter(
      ({ concept, completedAt }) =>
        concept.status === "COMPLETED" && completedAt !== null,
    )
    .sort(
      (a, b) =>
        Date.parse(b.completedAt ?? "") - Date.parse(a.completedAt ?? "") ||
        b.index - a.index,
    )
    .slice(0, 3);
  const userName = session.user ? fullName(session.user) : "colaborador";
  const exerciseCount = activeLesson
    ? getExerciseCountByConceptId(activeLesson.id)
    : 0;
  const currentResource = activeLesson
    ? getResourceByConceptId(activeLesson.id)
    : null;
  const completedLessons =
    analytics?.completedLessons ??
    path.filter((concept) => concept.status === "COMPLETED").length;
  const totalLessons = analytics?.totalLessons ?? path.length;
  const progressPercent =
    totalLessons === 0
      ? 0
      : Math.round((completedLessons / totalLessons) * 1000) / 10;
  const shortcutLesson = activeLesson ?? path[0] ?? null;
  const notesTarget = shortcutLesson
    ? paths.concept(shortcutLesson.id, "notes")
    : paths.knowledge;
  const practiceTarget = shortcutLesson
    ? paths.concept(shortcutLesson.id, "practice")
    : paths.knowledge;

  const leadershipSection = managerFeedback ? (
    <section
      className="home-leadership-card"
      aria-label="Direcionamento da sua Liderança"
    >
      <div className="home-leadership-card__top">
        <div className="home-leadership-card__badge-row">
          <span className="home-leadership-card__icon" aria-hidden="true">
            <Target size={18} strokeWidth={2} />
          </span>
          <div>
            <span className="home-eyebrow">RECADO DA SUA GESTÃO · DIRECIONAMENTO DA SUA LIDERANÇA</span>
            <h2 className="home-leadership-card__goal">{managerFeedback.goal}</h2>
          </div>
        </div>

        <div className="home-leadership-card__meta">
          <span
            className={`home-leadership-card__status home-leadership-card__status--${
              managerFeedback.studentReply
                ? "discussion"
                : managerFeedback.studentAckAt
                  ? "ack"
                  : "new"
            }`}
          >
            {managerFeedback.studentReply
              ? "EM_DISCUSSAO"
              : managerFeedback.studentAckAt
                ? "CIENTE"
                : "NOVO"}
          </span>
          {managerFeedback.sprintTag && (
            <span className="home-leadership-card__sprint">{managerFeedback.sprintTag}</span>
          )}
          <span className="home-leadership-card__by">
            Por {managerFeedback.managerName} ·{" "}
            {new Date(managerFeedback.createdAt || managerFeedback.updatedAt).toLocaleDateString("pt-BR")}
          </span>
          <button
            type="button"
            className="home-leadership-card__collapse"
            aria-expanded={!cardCollapsed}
            aria-label={cardCollapsed ? "Expandir direcionamento" : "Recolher direcionamento"}
            onClick={() => setCardCollapsed((prev) => !prev)}
          >
            {cardCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>

      {!cardCollapsed && (
        <>
          {managerFeedback.notes && (
            <p className="home-leadership-card__notes">{managerFeedback.notes}</p>
          )}

          {managerFeedback.studentReply && !replyOpen && (
            <div className="home-leadership-card__reply-box">
              <span className="home-leadership-card__reply-label">Sua resposta para a gestão:</span>
              <p>{managerFeedback.studentReply}</p>
            </div>
          )}

          <div className="home-leadership-card__actions">
            {managerFeedback.studentAckAt ? (
              <span className="home-leadership-card__ack-badge">
                <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
                Lido em {new Date(managerFeedback.studentAckAt).toLocaleDateString("pt-BR")}
              </span>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={busyFeedback}
                onClick={() => void handleAckFeedback()}
              >
                <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
                Marcar como Ciente
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="neutral"
              onClick={() => setReplyOpen((open) => !open)}
            >
              <MessageSquareReply size={15} strokeWidth={1.8} aria-hidden="true" />
              {managerFeedback.studentReply
                ? "Editar Resposta / Observação"
                : "Responder / Tirar Dúvida"}
            </Button>
          </div>

          {replyOpen && (
            <form className="home-leadership-card__reply-form" onSubmit={handleSendReply}>
              <label className="field__label" htmlFor="home-leadership-reply-input">
                Envie uma dúvida técnica ou comentário sobre este direcionamento
              </label>
              <textarea
                id="home-leadership-reply-input"
                className="field__input course-modal__textarea"
                rows={2}
                placeholder="Ex.: Estou praticando os exercícios de JDBC e gostaria de alinhar o padrão de DAO na próxima 1:1."
                value={replyText}
                onChange={(event) => setReplyText(event.target.value)}
              />
              <div className="home-leadership-card__reply-buttons">
                <Button
                  type="button"
                  size="sm"
                  variant="neutral"
                  onClick={() => setReplyOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={busyFeedback || !replyText.trim()}
                >
                  <Send size={14} strokeWidth={1.8} aria-hidden="true" />
                  {busyFeedback ? "Enviando…" : "Enviar Resposta"}
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  ) : null;

  return (
    <section className="home-executive">
      {header}

      <section className="home-hero" aria-label="Resumo da trilha e próxima aula">
        <div className="home-hero__action">
          <span className="home-hero__greeting">Olá, {userName}</span>
          <span className="home-eyebrow home-eyebrow--light">
            {activeLesson?.status === "IN_PROGRESS"
              ? "AULA EM ANDAMENTO"
              : activeLesson
                ? "PRÓXIMA AULA DA TRILHA"
                : "TRILHA CONCLUÍDA"}
          </span>
          {activeLesson && (
            <span className="home-hero__module">
              MÓDULO ATUAL · {areaById.get(activeLesson.areaId) ?? activeCourse.title}
            </span>
          )}
          <h2>{activeLesson?.title ?? "Parabéns pela jornada concluída"}</h2>
          <p>
            {activeLesson
              ? `${
                  currentResource?.duration
                    ? `Vídeo ${currentResource.duration}`
                    : "Aula técnica"
                } · ${exerciseCount} ${
                  exerciseCount === 1 ? "exercício" : "exercícios"
                }`
              : "Todas as aulas disponíveis estão concluídas."}
          </p>
          {activeLesson && (
            <Button
              className="home-hero__cta"
              to={paths.concept(activeLesson.id)}
              variant="primary"
              onClick={() => {
                if (activeLesson.status === "NOT_STARTED") {
                  startLesson(activeLesson.id);
                }
              }}
            >
              {activeLesson.status === "IN_PROGRESS"
                ? "Continuar aula"
                : "Começar aula"}
              <ArrowRight size={17} aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="home-hero__progress">
          <div className="home-hero__progress-heading">
            <span>CURSO ATIVO · {activeCourse.title.toUpperCase()}</span>
            <BookOpenCheck size={20} aria-hidden="true" />
          </div>
          <strong>
            {completedLessons} <span>de</span> {totalLessons}
          </strong>
          <span className="home-hero__progress-caption">
            aulas concluídas · {progressPercent.toLocaleString("pt-BR")}%
          </span>
          <div
            className="home-progress-track home-progress-track--hero"
            role="progressbar"
            aria-label="Progresso geral da trilha"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <div className="home-hero__focus">
            <Clock3 size={17} aria-hidden="true" />
            <span>
              <small>Tempo total de foco</small>
              <strong
                title={
                  analyticsError !== undefined
                    ? "Não foi possível carregar o tempo de foco."
                    : undefined
                }
              >
                {formatFocusTime(analytics?.focusSeconds)}
              </strong>
            </span>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-toolkit-title">
        <div className="home-section__heading">
          <div>
            <span className="home-eyebrow">ACESSO RÁPIDO</span>
            <h2 id="home-toolkit-title">Ferramentas de estudo</h2>
          </div>
        </div>
        <div className="home-toolkit">
          <Link className="home-toolkit__card" to={notesTarget}>
            <span className="home-toolkit__icon"><NotebookPen size={20} /></span>
            <span><strong>Minhas anotações</strong><small>Seu caderno técnico</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link className="home-toolkit__card" to={practiceTarget}>
            <span className="home-toolkit__icon"><Code2 size={20} /></span>
            <span><strong>Prática &amp; desafios</strong><small>Exercícios da aula atual</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link className="home-toolkit__card" to={paths.journey}>
            <span className="home-toolkit__icon"><Route size={20} /></span>
            <span><strong>Jornada completa</strong><small>Explore a trilha de aulas</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <div className="home-leadership-slot">{leadershipSection}</div>

      <section className="home-section" aria-labelledby="home-areas-title">
        <div className="home-section__heading">
          <div>
            <span className="home-eyebrow">MAPA DE APRENDIZAGEM</span>
            <h2 id="home-areas-title">Áreas de conhecimento</h2>
          </div>
          <span className="home-section__meta">
            {knowledgeAreas.length} {knowledgeAreas.length === 1 ? "módulo" : "módulos"}
          </span>
        </div>
        <div className="home-knowledge-grid">
          {knowledgeAreas.map((area) => (
            <KnowledgeAreaCard
              key={area.id}
              id={area.id}
              title={area.title}
              progress={area.progress}
              learnedConcepts={area.learnedConcepts}
              totalConcepts={area.totalConcepts}
              compact
            />
          ))}
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-sequence-title">
        <div className="home-section__heading">
          <div>
            <span className="home-eyebrow">PRÓXIMOS PASSOS</span>
            <h2 id="home-sequence-title">Próximas aulas da trilha</h2>
          </div>
          <Link className="home-text-link" to={paths.journey}>Ver jornada <ArrowRight size={15} /></Link>
        </div>
        <div className="home-feature-grid">
          <Card
            className="home-panel"
            style={{ borderRadius: "18px", padding: "20px" }}
          >
            <div className="home-panel__heading">
              <div>
                <h3>Próximas aulas</h3>
                <p>Na ordem pedagógica da trilha</p>
              </div>
              <Route size={20} aria-hidden="true" />
            </div>
            {nextLessons.length > 0 ? (
              <div className="home-lesson-list">
                {nextLessons.map(({ concept, position }) => (
                  <LessonRow
                    key={concept.id}
                    concept={concept}
                    areaTitle={areaById.get(concept.areaId) ?? "Trilha Java"}
                    position={position}
                  />
                ))}
              </div>
            ) : (
              <p className="home-empty">Todas as aulas da trilha foram concluídas.</p>
            )}
          </Card>
          <div className="home-metro-panel">
            <MetroMapPreview
              courseId={activeCourse.id}
              activeConceptId={activeLesson?.id}
            />
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-completed-title">
        <div className="home-section__heading">
          <div>
            <span className="home-eyebrow">ATIVIDADE REGISTRADA</span>
            <h2 id="home-completed-title">Aulas concluídas recentemente</h2>
          </div>
        </div>
        <Card
          className="home-panel"
          style={{ borderRadius: "18px", padding: "20px" }}
        >
          {recentlyCompleted.length > 0 ? (
            <div className="home-lesson-list">
              {recentlyCompleted.map(({ concept, completedAt }) => (
                <div className="home-completed-row" key={concept.id}>
                  <span className="home-completed-row__mark" aria-hidden="true">✓</span>
                  <span className="home-lesson-row__body">
                    <strong>{concept.title}</strong>
                    <span>
                      {new Date(completedAt ?? "").toLocaleDateString("pt-BR")}
                    </span>
                  </span>
                  <Link
                    className="home-completed-row__action"
                    aria-label={`Revisitar aula ${concept.title}`}
                    to={paths.concept(concept.id)}
                  >
                    Rever aula
                  </Link>
                  <Link
                    className="home-completed-row__action"
                    aria-label={`Abrir anotações de ${concept.title}`}
                    to={paths.concept(concept.id, "notes")}
                  >
                    Notas
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="home-empty">
              Suas conclusões recentes aparecerão aqui após finalizar uma aula.
            </p>
          )}
        </Card>
      </section>
    </section>
  );
}
