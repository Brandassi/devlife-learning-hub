import {
  Award,
  Check,
  GraduationCap,
  PlayCircle,
  Printer,
  ShieldCheck,
  Target,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ProgressBar from "../../components/ui/ProgressBar";
import { useAuth } from "../../hooks/useAuth";
import { getUserProgress, listUsers } from "../../platform/auth/userService";
import type { RemoteUserProgress } from "../../platform/auth/userService";
import { fullName } from "../../platform/identity/identity";
import type { User } from "../../platform/identity/identity";
import { paths } from "../../routes";
import { getActiveCourse, getUserCourse } from "../../services/courseService";
import {
  concepts as generatedConcepts,
  knowledgeAreas as generatedAreas,
} from "../../services/generatedData";
import type { ConceptStatus } from "../../types/Concept";

interface StudentModuleMetric {
  id: string;
  title: string;
  completed: number;
  inProgress: number;
  total: number;
  percent: number;
  status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED";
}

interface StudentProgressAnalytics {
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  completedModules: number;
  totalModules: number;
  currentLessonTitle: string;
  currentLessonModule: string;
  modules: StudentModuleMetric[];
}

function readLocalProgressForUser(
  userId: string,
  isBootstrapUser: boolean,
): Record<string, { status?: string; watchedPercent?: number; currentTime?: number }> | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const owner = window.localStorage.getItem("devlife.owner.v1");
    const keysToTry = [
      ...(owner === userId ? ["devlife.progress.v2"] : []),
      `devlife.stash.${userId}.devlife.progress.v2`,
      ...(isBootstrapUser ? ["devlife.stash.legacy.devlife.progress.v2", "devlife.progress.v2"] : []),
    ];

    for (const key of keysToTry) {
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        continue;
      }
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === "object" &&
        "concepts" in parsed &&
        parsed.concepts &&
        typeof parsed.concepts === "object"
      ) {
        return parsed.concepts as Record<
          string,
          { status?: string; watchedPercent?: number; currentTime?: number }
        >;
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  return null;
}

function normalizeStatus(
  rawStatus: string | undefined,
  watchedPercent = 0,
  currentTime = 0,
): ConceptStatus {
  if (rawStatus === "COMPLETED" || rawStatus === "REVIEW_NEEDED" || watchedPercent >= 98) {
    return "COMPLETED";
  }
  if (rawStatus === "IN_PROGRESS" || watchedPercent > 0 || currentTime > 0) {
    return "IN_PROGRESS";
  }
  return "NOT_STARTED";
}

function computeStudentAnalytics(
  user: User | null,
  remote: RemoteUserProgress | null,
): StudentProgressAnalytics {
  const isBootstrapUser = user !== null && user.username.toLowerCase() === "gustavo";
  const localConcepts = user ? readLocalProgressForUser(user.id, isBootstrapUser) : null;
  const remoteConcepts = remote?.concepts ?? {};
  const hasRemoteEntries = Object.keys(remoteConcepts).length > 0;
  const hasLocalEntries = localConcepts !== null && Object.keys(localConcepts).length > 0;

  const statusByConceptId = new Map<string, ConceptStatus>();

  for (const concept of generatedConcepts) {
    const remoteEntry = remoteConcepts[concept.id];
    const localEntry = localConcepts?.[concept.id];

    if (remoteEntry) {
      statusByConceptId.set(
        concept.id,
        normalizeStatus(remoteEntry.status, remoteEntry.watchedPercent, remoteEntry.currentTime),
      );
    } else if (localEntry) {
      statusByConceptId.set(
        concept.id,
        normalizeStatus(localEntry.status, localEntry.watchedPercent, localEntry.currentTime),
      );
    } else if (isBootstrapUser && !hasRemoteEntries && !hasLocalEntries) {
      statusByConceptId.set(concept.id, normalizeStatus(concept.status));
    } else if (isBootstrapUser && concept.status === "COMPLETED") {
      statusByConceptId.set(concept.id, "COMPLETED");
    } else {
      statusByConceptId.set(concept.id, "NOT_STARTED");
    }
  }

  const areaTitleById = new Map(generatedAreas.map((area) => [area.id, area.title]));

  let completedLessons = 0;
  let activeConcept =
    (remote?.lastConceptId
      ? generatedConcepts.find((item) => item.id === remote.lastConceptId)
      : undefined) ?? null;

  for (const concept of generatedConcepts) {
    const status = statusByConceptId.get(concept.id) ?? "NOT_STARTED";
    if (status === "COMPLETED") {
      completedLessons += 1;
    } else if (status === "IN_PROGRESS" && activeConcept === null) {
      activeConcept = concept;
    }
  }

  if (activeConcept === null && completedLessons > 0 && completedLessons < generatedConcepts.length) {
    activeConcept =
      generatedConcepts.find(
        (concept) => (statusByConceptId.get(concept.id) ?? "NOT_STARTED") !== "COMPLETED",
      ) ?? null;
  }

  const totalLessons = generatedConcepts.length;
  const progressRatio = totalLessons === 0 ? 0 : (completedLessons / totalLessons) * 100;
  const progressPercent = Math.round(progressRatio * 10) / 10;

  const modules: StudentModuleMetric[] = generatedAreas.map((area) => {
      const areaConcepts = generatedConcepts.filter((concept) => concept.areaId === area.id);
      const total = areaConcepts.length;
      let completed = 0;
      let inProgress = 0;

      for (const concept of areaConcepts) {
        const st = statusByConceptId.get(concept.id) ?? "NOT_STARTED";
        if (st === "COMPLETED") {
          completed += 1;
        } else if (st === "IN_PROGRESS") {
          inProgress += 1;
        }
      }

      const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
      const status: StudentModuleMetric["status"] =
        total > 0 && completed === total
          ? "COMPLETED"
          : completed > 0 || inProgress > 0
            ? "IN_PROGRESS"
            : "NOT_STARTED";

      return {
        id: area.id,
        title: area.title,
        completed,
        inProgress,
        total,
        percent,
        status,
      };
    });

  const completedModules = modules.filter((m) => m.status === "COMPLETED").length;

  const currentLessonTitle =
    completedLessons >= totalLessons && totalLessons > 0
      ? "Trilha concluída"
      : activeConcept
        ? activeConcept.title
        : "Não iniciada";

  const currentLessonModule =
    completedLessons >= totalLessons && totalLessons > 0
      ? "Todos os módulos finalizados"
      : activeConcept
        ? `Módulo: ${areaTitleById.get(activeConcept.areaId) ?? activeConcept.areaId}`
        : `Próxima: ${generatedConcepts[0]?.title ?? "Introdução"}`;

  return {
    completedLessons,
    totalLessons,
    progressPercent,
    completedModules,
    totalModules: modules.length,
    currentLessonTitle,
    currentLessonModule,
    modules,
  };
}

export default function ManagerView() {
  const { session } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [remoteProgress, setRemoteProgress] = useState<RemoteUserProgress | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(true);

  useEffect(() => {
    let active = true;

    listUsers()
      .then((list) => {
        if (!active) {
          return;
        }
        const collaborators = list.filter((u) => u.role !== "MANAGER");
        const pool = collaborators.length > 0 ? collaborators : list;
        setUsers(pool);

        const preferred =
          pool.find((u) => u.username.toLowerCase() === "gustavo") ??
          pool[0] ??
          null;
        if (preferred) {
          setSelectedUserId(preferred.id);
        }
        setLoadingUsers(false);
      })
      .catch(() => {
        if (active) {
          setLoadingUsers(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? session.user ?? null,
    [users, selectedUserId, session.user],
  );

  useEffect(() => {
    if (!selectedUser) {
      return;
    }

    let active = true;
    getUserProgress(selectedUser.id).then((progress) => {
      if (active) {
        setRemoteProgress(progress);
      }
    });

    return () => {
      active = false;
    };
  }, [selectedUser]);

  const analytics = useMemo(
    () => computeStudentAnalytics(selectedUser, remoteProgress),
    [selectedUser, remoteProgress],
  );

  const activeCourse = selectedUser
    ? getUserCourse(selectedUser.id, selectedUser.courseId)
    : getActiveCourse();
  const collaboratorName = selectedUser ? fullName(selectedUser) : "Colaborador DevLife";
  const collaboratorHandle = selectedUser?.username ? `@${selectedUser.username}` : "";
  const collaboratorEmail = selectedUser?.email ?? "";

  const progressFormatted = analytics.progressPercent.toLocaleString("pt-BR", {
    minimumFractionDigits: analytics.progressPercent % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  });

  const trainingStatus =
    analytics.progressPercent >= 100
      ? "Formação Concluída"
      : analytics.completedLessons > 0
        ? "Em Capacitação Ativa"
        : "Não Iniciado";

  const kpis = [
    {
      label: "Aulas Concluídas / Total",
      value: `${analytics.completedLessons} / ${analytics.totalLessons} aulas`,
      detail: `${analytics.completedLessons} de ${analytics.totalLessons} aulas finalizadas na trilha`,
      icon: GraduationCap,
    },
    {
      label: "Percentual Geral de Conclusão",
      value: `${progressFormatted}%`,
      detail: `Taxa real de conclusão em ${activeCourse.title}`,
      icon: Target,
    },
    {
      label: "Módulos Concluídos / Total",
      value: `${analytics.completedModules} / ${analytics.totalModules} módulos`,
      detail: "Módulos com 100% das aulas concluídas",
      icon: Award,
    },
    {
      label: "Aula Atual / Em Andamento",
      value: analytics.currentLessonTitle,
      detail: analytics.currentLessonModule,
      icon: PlayCircle,
    },
  ];

  return (
    <main className="manager-page">
      {session.role !== "MANAGER" && (
        <Breadcrumb
          items={[
            { label: "Plataforma", to: paths.platform },
            { label: "Visão de Gestão", to: paths.manager },
          ]}
        />
      )}

      <div className="manager-view">
        <section className="manager-selector-bar" aria-label="Seleção de colaborador">
          <div className="manager-selector-bar__label">
            <span className="manager-selector-bar__icon" aria-hidden="true">
              <Users size={18} strokeWidth={1.8} />
            </span>
            <div>
              <label htmlFor="manager-user-select" className="manager-selector-bar__title">
                Colaborador Avaliado
              </label>
              <span className="manager-selector-bar__hint">
                Selecione o aluno para consultar o progresso real de aulas e módulos
              </span>
            </div>
          </div>

          <div className="manager-selector-bar__control">
            <select
              id="manager-user-select"
              className="field__input field__select manager-user-select"
              value={selectedUser?.id ?? ""}
              disabled={loadingUsers || users.length === 0}
              onChange={(event) => setSelectedUserId(event.target.value)}
            >
              {users.length === 0 ? (
                <option value={selectedUser?.id ?? ""}>
                  {collaboratorName} ({collaboratorEmail || "Sem e-mail"}) — {activeCourse.title}
                </option>
              ) : (
                users.map((user) => {
                  const userCourse = getUserCourse(user.id, user.courseId);
                  return (
                    <option key={user.id} value={user.id}>
                      {fullName(user)} ({user.email} · @{user.username}) — {userCourse.title}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </section>

        <section className="manager-hero" aria-label="Identificação do colaborador e trilha ativa">
          <div className="manager-hero__top">
            <div className="manager-hero__identity">
              <span className="eyebrow">Acompanhamento Executivo de Capacitação Técnica</span>
              <h1 className="manager-hero__name">
                {collaboratorName}
                {collaboratorHandle && (
                  <span className="manager-hero__handle">{collaboratorHandle}</span>
                )}
              </h1>
              <p className="manager-hero__role">
                {collaboratorEmail && (
                  <>
                    <span>{collaboratorEmail}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>Área: {activeCourse.category}</span>
                <span aria-hidden="true">·</span>
                <strong>Trilha ativa: {activeCourse.title}</strong>
              </p>
            </div>

            <div className="manager-hero__actions">
              <span className="manager-hero__status">
                <ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
                {trainingStatus}
              </span>

              <Button
                variant="primary"
                onClick={() => window.print()}
                className="manager-print-btn"
              >
                <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
                Exportar Relatório 1:1
              </Button>
            </div>
          </div>

          <div className="manager-hero__progress">
            <div className="manager-hero__progress-meta">
              <span>Taxa de conclusão da formação ({activeCourse.title})</span>
              <strong>{progressFormatted}%</strong>
            </div>
            <ProgressBar
              value={Math.round(analytics.progressPercent)}
              label={`Taxa de conclusão geral: ${progressFormatted}%`}
            />
          </div>
        </section>

        <section className="analytics-kpi-grid manager-kpi-grid" aria-label="Quadro de métricas de progresso">
          {kpis.map(({ label, value, detail, icon: Icon }) => (
            <article className="analytics-kpi manager-kpi" key={label}>
              <span className="analytics-kpi__icon" aria-hidden="true">
                <Icon size={21} strokeWidth={2} />
              </span>
              <span className="analytics-kpi__label">{label}</span>
              <strong className="analytics-kpi__value manager-kpi__value">{value}</strong>
              <span className="analytics-kpi__detail">{detail}</span>
            </article>
          ))}
        </section>

        <section className="analytics-section" aria-labelledby="manager-competencies-title">
          <div className="analytics-section__heading">
            <div>
              <span className="analytics-section__eyebrow">MATRIZ DE COMPETÊNCIAS POR MÓDULO</span>
              <h2 id="manager-competencies-title">Mapeamento de Competências Técnicas</h2>
            </div>
            <span className="analytics-section__count">
              {analytics.completedModules} de {analytics.totalModules} módulos concluídos
            </span>
          </div>

          <div className="analytics-modules-grid manager-competencies-grid">
            {analytics.modules.map((module) => {
              const isCompleted = module.status === "COMPLETED";
              const isInProgress = module.status === "IN_PROGRESS";

              return (
                <article className="analytics-module manager-module" key={module.id}>
                  <div className="analytics-module__header">
                    <h3>{module.title}</h3>
                    <span
                      className={`analytics-module__status${
                        isCompleted
                          ? " analytics-module__status--complete"
                          : isInProgress
                            ? " analytics-module__status--active"
                            : ""
                      }`}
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
                      {module.completed} / {module.total} aulas
                    </span>
                    <strong>{module.percent}%</strong>
                  </div>

                  <ProgressBar
                    value={module.percent}
                    label={`${module.title}: ${module.percent}% concluído`}
                  />
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
