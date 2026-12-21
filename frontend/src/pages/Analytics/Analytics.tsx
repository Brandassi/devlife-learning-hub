import {
  ArrowRight,
  BadgeCheck,
  BookMarked,
  Check,
  CheckCircle2,
  Clock3,
  Code2,
  FileCheck2,
  Flame,
  Gauge,
  PlayCircle,
  Siren,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ProgressBar from "../../components/ui/ProgressBar";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { paths } from "../../routes";
import { getPlaybookChaptersWithStatus } from "../../services/architecturePlaybookService";
import {
  getCorporateAnalytics,
  type CorporateAnalytics,
} from "../../services/corporateAnalyticsService";
import {
  getStoredChallengeResults,
} from "../../services/lessonChallengeService";
import {
  loadGovernanceMetrics,
  type GovernanceMetrics,
} from "../../services/governanceMetrics";
import { effectiveStreak } from "../../services/incidentLabService";
import {
  buildMaturityOverview,
  formatDays,
  PRACTICAL_COMPETENCIES,
  type MaturityOverview,
} from "../../services/maturityAnalyticsService";

interface AnalyticsPageData {
  analytics: CorporateAnalytics;
  overview: MaturityOverview;
}

async function loadAnalyticsPage(userId: string): Promise<AnalyticsPageData> {
  const [analytics, governance] = await Promise.all([
    getCorporateAnalytics(),
    loadGovernanceMetrics(userId, true).catch((error: unknown): GovernanceMetrics | null => {
      console.warn("[analytics] Métricas de governança indisponíveis:", error);
      return null;
    }),
  ]);
  const playbook = getPlaybookChaptersWithStatus();
  const exerciseResults = Object.values(getStoredChallengeResults()).filter(
    (result) =>
      result !== null &&
      typeof result === "object" &&
      typeof result.correct === "boolean" &&
      Number.isFinite(result.attempts) &&
      result.attempts > 0,
  );

  const overview = buildMaturityOverview({
    lessons: { completed: analytics.completedLessons, total: analytics.totalLessons },
    exercises: {
      correct: exerciseResults.filter((result) => result.correct).length,
      total: exerciseResults.length,
    },
    focusSeconds: analytics.focusSeconds,
    playbook: { unlocked: playbook.unlockedCount, total: playbook.totalChapters },
    governance,
    streakDays: effectiveStreak(governance?.incidents.streak ?? null),
  });

  return { analytics, overview };
}

function formatFocusTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "Sem tempo registrado";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return minutes === 0 && seconds > 0
      ? `${seconds} s`
      : `${minutes} min`;
  }

  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

interface DimensionCardProps {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  percent: number;
  headline: string;
  rows: { label: string; value: string }[];
  badge?: { icon: LucideIcon; label: string } | null;
  to: string;
  action: string;
  unavailable?: boolean;
}

function DimensionCard({
  id,
  icon: Icon,
  eyebrow,
  title,
  percent,
  headline,
  rows,
  badge,
  to,
  action,
  unavailable,
}: DimensionCardProps) {
  const BadgeIcon = badge?.icon;

  return (
    <article className="analytics-dimension" aria-labelledby={`analytics-dimension-${id}`}>
      <div className="analytics-dimension__top">
        <span className="analytics-dimension__icon" aria-hidden="true">
          <Icon size={22} strokeWidth={2} />
        </span>
        <div className="analytics-dimension__titles">
          <span className="analytics-section__eyebrow">{eyebrow}</span>
          <h3 id={`analytics-dimension-${id}`}>{title}</h3>
        </div>
      </div>
      <p className="analytics-dimension__headline">
        {unavailable ? "Indisponível" : headline}
      </p>
      {unavailable ? (
        <p className="analytics-dimension__note">
          Não foi possível ler estes números agora. Tente novamente em instantes.
        </p>
      ) : (
        <>
          <ProgressBar value={percent} label={`${title}: ${percent}% concluído`} />
          <dl className="analytics-dimension__rows">
            {rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="analytics-dimension__footer">
        {badge && BadgeIcon ? (
          <span className="analytics-badge analytics-badge--warning">
            <BadgeIcon size={14} aria-hidden="true" />
            {badge.label}
          </span>
        ) : (
          <span />
        )}
        <Button to={to} variant="neutral" size="sm">
          {action}
          <ArrowRight size={15} aria-hidden="true" />
        </Button>
      </div>
    </article>
  );
}

function AnalyticsContent({ page }: { page: AnalyticsPageData }) {
  const { analytics: data, overview } = page;
  const unavailable = !overview.governanceAvailable;
  const kpis = [
    {
      label: "Auditoria OpenAPI",
      value: unavailable ? "—" : `${overview.audits.done}/${overview.audits.total}`,
      detail: unavailable
        ? "Governança indisponível"
        : "Contratos auditados com sucesso",
      icon: FileCheck2,
    },
    {
      label: "Chamados mitigados",
      value: unavailable
        ? "—"
        : overview.incidents.total === 0
          ? "Sem registros"
          : `${overview.incidents.done}/${overview.incidents.total}`,
      detail: unavailable
        ? "Governança indisponível"
        : overview.incidents.total === 0
          ? "Nenhum chamado registrado"
          : "Incidentes de produção resolvidos no War Room",
      icon: Siren,
    },
    {
      label: "Progresso da trilha",
      value: `${overview.lessons.done}/${overview.lessons.total}`,
      detail: "Aulas concluídas nesta formação",
      icon: BookMarked,
    },
    {
      label: "Sequência ativa",
      value: formatDays(overview.streakDays),
      detail:
        overview.streakDays > 0
          ? "Dias seguidos com o Chamado do Dia resolvido"
          : "Resolva o Chamado do Dia para iniciar",
      icon: Flame,
    },
  ];

  return (
    <div className="analytics-dashboard">
      <section
        className="analytics-hero"
        aria-labelledby="analytics-hero-title"
      >
        <div className="analytics-hero__main">
          <span className="analytics-section__eyebrow">RESUMO DE MATURIDADE</span>
          <h2 id="analytics-hero-title">Sua evolução técnica em um só lugar</h2>
          <p>
            Trilha, Playbook, War Room e Governança de APIs consolidados no
            seu progresso.
          </p>
          <ul className="analytics-badges" aria-label="Status">
            {overview.badges.map((badge) => (
              <li key={badge.id}>
                <span className={`analytics-badge analytics-badge--${badge.tone}`}>
                  <BadgeCheck size={14} aria-hidden="true" />
                  {badge.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="analytics-hero__stats">
          <div className="analytics-hero__stat">
            <span className="analytics-hero__icon" aria-hidden="true">
              <Gauge size={20} />
            </span>
            <strong>{overview.globalPercent}%</strong>
            <span>Índice parcial (trilha, Playbook, incidentes e auditoria OpenAPI)</span>
          </div>
          <div className="analytics-hero__stat">
            <span className="analytics-hero__icon" aria-hidden="true">
              <Clock3 size={20} />
            </span>
            <strong>{data.focusAvailable ? formatFocusTime(overview.focusSeconds) : "Indisponível"}</strong>
            <span>{data.focusAvailable ? "Tempo líquido de foco" : "Tempo de foco não disponível nesta sessão"}</span>
          </div>
        </div>
      </section>

      <section
        className="analytics-section"
        aria-labelledby="analytics-dimensions-title"
      >
        <div className="analytics-section__heading">
          <div>
            <span className="analytics-section__eyebrow">4 DIMENSÕES</span>
            <h2 id="analytics-dimensions-title">Dimensões de engenharia</h2>
          </div>
        </div>
        <div className="analytics-dimensions-grid">
          <DimensionCard
            id="trail"
            icon={Code2}
            eyebrow="TRILHA CORE JAVA"
            title="Aulas e exercícios"
            percent={overview.trailPercent}
            headline={data.totalLessons === 0
              ? "Nenhuma aula disponível nesta formação"
              : `${data.completedLessons} de ${data.totalLessons} aulas concluídas`}
            rows={[
              {
                label: "Exercícios corretos (resultado mais recente)",
                value: overview.exercises.total === 0
                  ? "Sem tentativas registradas"
                  : `${overview.exercises.done} de ${overview.exercises.total}`,
              },
              { label: "Tempo de foco", value: data.focusAvailable ? formatFocusTime(data.focusSeconds) : "Indisponível" },
              { label: "Tempo de vídeo assistido", value: data.videoAvailable ? formatFocusTime(data.videoSeconds) : "Indisponível" },
              {
                label: "Módulos finalizados",
                value: `${data.completedModules} de ${data.totalModules}`,
              },
            ]}
            to={paths.journey}
            action="Abrir trilha"
          />
          <DimensionCard
            id="playbook"
            icon={BookMarked}
            eyebrow="PLAYBOOK CORPORATIVO"
            title="Capítulos de arquitetura"
            percent={overview.playbook.percent}
            headline={`${overview.playbook.done} de ${overview.playbook.total} capítulos`}
            rows={[
              { label: "Desbloqueados", value: String(overview.playbook.done) },
              {
                label: "Bloqueados",
                value: String(overview.playbook.total - overview.playbook.done),
              },
            ]}
            to={paths.playbook}
            action="Abrir Playbook"
          />
          <DimensionCard
            id="war-room"
            icon={Siren}
            eyebrow="SUSTENTAÇÃO & WAR ROOM"
            title="Incidentes de produção"
            percent={overview.incidents.percent}
            headline={overview.incidents.total === 0
              ? "Nenhum chamado registrado"
              : `${overview.incidents.done} de ${overview.incidents.total} mitigados`}
            rows={[
              { label: "Mitigados", value: String(overview.incidents.done) },
              { label: "Assertividade nas primeiras tentativas conhecidas", value: overview.incidentAccuracyPercent === null ? "Sem dados" : `${overview.incidentAccuracyPercent}%` },
              {
                label: "Pendentes",
                value: String(overview.incidents.total - overview.incidents.done),
              },
            ]}
            badge={{ icon: Flame, label: `Sequência: ${formatDays(overview.streakDays)}` }}
            to={paths.incidents}
            action="Abrir War Room"
            unavailable={unavailable}
          />
          <DimensionCard
            id="governance"
            icon={ShieldCheck}
            eyebrow="AUDITORIA OPENAPI"
            title="Contratos de API"
            percent={overview.audits.percent}
            headline={overview.audits.total === 0
              ? "Nenhuma auditoria registrada"
              : `${overview.audits.done} de ${overview.audits.total} contratos auditados`}
            rows={[
              {
                label: "Contratos OpenAPI auditados",
                value: `${overview.audits.done} de ${overview.audits.total}`,
              },
              { label: "Linter OpenAPI executado", value: overview.activities ? `${overview.activities.lintedCount} de ${overview.audits.total}` : "Indisponível" },
            ]}
            to={paths.apiGovernance}
            action="Abrir auditoria"
            unavailable={unavailable}
          />
        </div>
      </section>

      <section className="analytics-kpi-grid" aria-label="Indicadores rápidos">
        {kpis.map(({ label, value, detail, icon: Icon }) => (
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
        aria-labelledby="analytics-skills-title"
      >
        <div className="analytics-section__heading">
          <div>
            <span className="analytics-section__eyebrow">COMPETÊNCIAS PRÁTICAS</span>
            <h2 id="analytics-skills-title">Competências homologadas</h2>
          </div>
          <span className="analytics-section__count">
            {PRACTICAL_COMPETENCIES.length} competências
          </span>
        </div>
        <ul className="analytics-skills">
          {PRACTICAL_COMPETENCIES.map((skill) => (
            <li className="analytics-skill" key={skill}>
              <Check size={14} aria-hidden="true" />
              {skill}
            </li>
          ))}
        </ul>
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
        {data.modules.length === 0 ? (
          <div className="analytics-empty" role="status">
            <BookMarked size={18} aria-hidden="true" />
            <p>Esta formação ainda não possui módulos publicados.</p>
          </div>
        ) : <div className="analytics-modules-grid">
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
        </div>}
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
  const { session } = useAuth();
  const state = useAsyncData(loadAnalyticsPage, session.userId);

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <h1 className="page-title">Análises</h1>
      <AsyncBoundary state={state}>
        {(page) => <AnalyticsContent page={page} />}
      </AsyncBoundary>
    </>
  );
}
