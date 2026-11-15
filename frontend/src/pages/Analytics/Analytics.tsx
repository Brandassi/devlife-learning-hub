import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  GraduationCap,
  PlayCircle,
  Target,
} from "lucide-react";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ProgressBar from "../../components/ui/ProgressBar";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import {
  getCorporateAnalytics,
  type CorporateAnalytics,
} from "../../services/corporateAnalyticsService";

const loadAnalytics = () => getCorporateAnalytics();

function formatFocusTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return minutes === 0 && seconds > 0
      ? `${seconds} s`
      : `${minutes} min`;
  }

  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

function AnalyticsContent({ data }: { data: CorporateAnalytics }) {
  const progressPercent =
    data.totalLessons === 0
      ? 0
      : Math.round((data.completedLessons / data.totalLessons) * 100);
  const metrics = [
    {
      label: "Aulas concluídas",
      value: `${data.completedLessons} / ${data.totalLessons}`,
      detail: `${progressPercent}% do conteúdo total finalizado`,
      icon: GraduationCap,
    },
    {
      label: "Tempo em foco",
      value: formatFocusTime(data.focusSeconds),
      detail: "Tempo ativo registrado",
      icon: Clock3,
    },
    {
      label: "Aulas em andamento",
      value: String(data.inProgressLessons),
      detail: "Aulas prontas para continuar",
      icon: PlayCircle,
    },
    {
      label: "Progresso da trilha",
      value: `${progressPercent}%`,
      detail: `${data.completedModules} de ${data.totalModules} módulos finalizados`,
      icon: Target,
    },
  ];

  return (
    <div className="analytics-dashboard">
      <section className="analytics-kpi-grid" aria-label="Indicadores da trilha">
        {metrics.map(({ label, value, detail, icon: Icon }) => (
          <article className="analytics-kpi" key={label}>
            <span className="analytics-kpi__icon" aria-hidden="true">
              <Icon size={21} strokeWidth={2} />
            </span>
            <span className="analytics-kpi__label">{label}</span>
            <strong className="analytics-kpi__value">{value}</strong>
            <span className="analytics-kpi__detail">{detail}</span>
          </article>
        ))}
      </section>

      <section
        className="analytics-section"
        aria-labelledby="analytics-modules-title"
      >
        <div className="analytics-section__heading">
          <div>
            <span className="analytics-section__eyebrow">TRILHA TÉCNICA</span>
            <h2 id="analytics-modules-title">Progresso dos módulos</h2>
          </div>
          <span className="analytics-section__count">
            {data.modules.length} módulos
          </span>
        </div>
        <div className="analytics-modules-grid">
          {data.modules.map((module) => {
            const isCompleted =
              module.total > 0 && module.completed === module.total;
            const isInProgress = module.percent > 0 && !isCompleted;

            return (
              <article className="analytics-module" key={module.id}>
                <div className="analytics-module__header">
                  <h3>{module.title}</h3>
                  <span
                    className={`analytics-module__status${isCompleted ? " analytics-module__status--complete" : isInProgress ? " analytics-module__status--active" : ""}`}
                  >
                    {isCompleted ? (
                      <>
                        <Check size={14} aria-hidden="true" />
                        Concluído
                      </>
                    ) : isInProgress ? (
                      "Em andamento"
                    ) : (
                      "Não iniciado"
                    )}
                  </span>
                </div>
                <div className="analytics-module__metrics">
                  <span>
                    {module.completed}/{module.total} aulas
                  </span>
                  <strong>{module.percent}%</strong>
                </div>
                <ProgressBar
                  value={module.percent}
                  label={`${module.title}: ${module.completed} de ${module.total} aulas concluídas`}
                />
              </article>
            );
          })}
        </div>
      </section>

      <section
        className="analytics-section"
        aria-labelledby="analytics-active-title"
      >
        <div className="analytics-section__heading">
          <div>
            <span className="analytics-section__eyebrow">RETOMAR ESTUDO</span>
            <h2 id="analytics-active-title">Aulas em andamento</h2>
          </div>
          <span className="analytics-section__count">
            {data.inProgressLessonList.length} aulas
          </span>
        </div>
        {data.inProgressLessonList.length > 0 ? (
          <div className="analytics-lessons-grid">
            {data.inProgressLessonList.map((lesson) => (
              <article className="analytics-lesson" key={lesson.id}>
                <span className="analytics-lesson__module">
                  {lesson.areaTitle}
                </span>
                <h3>{lesson.title}</h3>
                <Button
                  className="analytics-lesson__action"
                  to={paths.concept(lesson.id)}
                  variant="neutral"
                  size="sm"
                >
                  <PlayCircle size={16} aria-hidden="true" />
                  Continuar aula
                  <ArrowRight size={15} aria-hidden="true" />
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <div className="analytics-empty">
            <CheckCircle2 size={22} aria-hidden="true" />
            <p>Nenhuma aula em andamento no momento.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export default function Analytics() {
  const state = useAsyncData(loadAnalytics);

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <h1 className="page-title">Análises</h1>
      <AsyncBoundary state={state}>
        {(data) => <AnalyticsContent data={data} />}
      </AsyncBoundary>
    </>
  );
}
