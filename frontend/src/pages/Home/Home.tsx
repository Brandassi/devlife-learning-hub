import {
  ArrowRight,
  BookOpenCheck,
  Code2,
  Clock3,
  NotebookPen,
  Route,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import MetroMapPreview from "../../components/graph/MetroMapPreview";
import KnowledgeAreaCard from "../../components/knowledge/KnowledgeAreaCard";
import SearchTrigger from "../../components/search/SearchTrigger";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { paths } from "../../routes";
import { fullName } from "../../platform/identity/identity";
import { getActiveCourse, subscribeActiveCourse } from "../../services/courseService";
import {
  getConcepts,
  getKnowledgeAreas,
} from "../../services/knowledgeService";
import { getCorporateAnalytics } from "../../services/corporateAnalyticsService";
import { getVideoProgress, startLesson } from "../../services/progressService";
import { getExercisesByConceptId } from "../../services/exerciseService";
import { getResourceByConceptId } from "../../services/resourceService";
import type { Concept } from "../../types/Concept";
import { getActiveLesson } from "../../utils/learningPath";

const loadAnalytics = () => getCorporateAnalytics();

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

export default function Home() {
  const { data: knowledgeAreas } = useAsyncData(getKnowledgeAreas);
  const { data: path } = useAsyncData(getConcepts);
  const { data: analytics, error: analyticsError } =
    useAsyncData(loadAnalytics);
  const { session } = useAuth();
  const [activeCourseTitle, setActiveCourseTitle] = useState(() => getActiveCourse().title);

  useEffect(() => {
    return subscribeActiveCourse(() => {
      setActiveCourseTitle(getActiveCourse().title);
    });
  }, []);

  if (!knowledgeAreas || !path) {
    return null;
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
    ? getExercisesByConceptId(activeLesson.id).length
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
  const notesTarget = activeLesson
    ? paths.concept(activeLesson.id, "notes")
    : paths.knowledge;
  const practiceTarget = activeLesson
    ? `${paths.concept(activeLesson.id)}#pratica`
    : paths.knowledge;

  return (
    <main className="home-executive">
      <header className="home-executive__header">
        <span className="eyebrow">{activeCourseTitle}</span>
        <div className="home-executive__search">
          <SearchTrigger label="Buscar aulas, notas e conteúdo" />
        </div>
      </header>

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
              {areaById.get(activeLesson.areaId) ?? activeCourseTitle}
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
            <span>{activeCourseTitle.toUpperCase()}</span>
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

      <section className="home-section" aria-labelledby="home-areas-title">
        <div className="home-section__heading">
          <div>
            <span className="home-eyebrow">MAPA DE APRENDIZAGEM</span>
            <h2 id="home-areas-title">Áreas de conhecimento</h2>
          </div>
          <span className="home-section__meta">
            {knowledgeAreas.length} módulos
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
            style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: "18px", padding: "20px" }}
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
            <MetroMapPreview activeConceptId={activeLesson?.id} />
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
          style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: "18px", padding: "20px" }}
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
                    aria-label={`Revisitar aula ${concept.title}`}
                    to={paths.concept(concept.id)}
                  >
                    Rever aula
                  </Link>
                  <Link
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
    </main>
  );
}
