import {
  Archive,
  Award,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  GraduationCap,
  History,
  KeyRound,
  MessageSquarePlus,
  MessageSquareReply,
  PlayCircle,
  Printer,
  RotateCcw,
  ShieldCheck,
  Target,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { flushSync } from "react-dom";
import type { FormEvent } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ProgressBar from "../../components/ui/ProgressBar";
import {
  buildExecutiveReportData,
  downloadExecutiveReport,
} from "../../services/reportExportService";
import type { ExecutiveReportData } from "../../services/reportExportService";
import { getVideoStudySeconds } from "../../services/videoStudyTime";
import ExecutiveReport from "./ExecutiveReport";
import { GOVERNANCE_AUDITS_STORAGE_KEY } from "../../services/apiGovernanceService";
import { loadGovernanceMetrics } from "../../services/governanceMetrics";
import type { GovernanceMetrics } from "../../services/governanceMetrics";
import { useAuth } from "../../hooks/useAuth";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import {
  getManagerFeedback,
  getManagerFeedbackHistory,
  getUserProgress,
  listCollaborators,
  reportUserFailure,
  saveManagerFeedback,
  updateFeedbackStatus,
  updateOwnPassword,
} from "../../platform/auth/userService";
import type { ManagerFeedbackRecord, RemoteUserProgress } from "../../platform/auth/userService";
import { fullName } from "../../platform/identity/identity";
import type { User } from "../../platform/identity/identity";
import { paths } from "../../routes";
import {
  getActiveCourse,
  subscribeActiveCourse,
  getUserCourseIfAvailable,
} from "../../services/courseService";
import {
  computeStudentAnalytics,
  getCourseAnalyticsConceptIds,
} from "../../services/managerAnalytics";
import {
  getConceptChallengeResult,
  subscribeToChallengeResults,
} from "../../services/lessonChallengeService";
import type { StoredChallengeResult } from "../../services/lessonChallengeService";
import { isFirebaseMode } from "../../persistence/config";

const EMPTY_CHALLENGE_RESULTS: ReadonlyMap<string, StoredChallengeResult> = new Map();

function loadCurrentCourseChallengeResults(): Map<string, StoredChallengeResult> {
  const results = new Map<string, StoredChallengeResult>();
  const course = getActiveCourse();
  for (const conceptId of getCourseAnalyticsConceptIds(course)) {
    const result = getConceptChallengeResult(conceptId);
    if (result) {
      results.set(conceptId, result);
    }
  }
  return results;
}

export default function ManagerView() {
  const { session } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [progressRevision, setProgressRevision] = useState(0);
  const [progressState, setProgressState] = useState<{
    userId: string;
    revision: number;
    progress: RemoteUserProgress | null;
    error: boolean;
  } | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});

  // Sprint Feedback state
  const [feedbackGoal, setFeedbackGoal] = useState("");
  const [feedbackNotes, setFeedbackNotes] = useState("");
  const [feedbackSprintTag, setFeedbackSprintTag] = useState("");
  const [lastFeedback, setLastFeedback] = useState<ManagerFeedbackRecord | null>(null);
  const [feedbackHistory, setFeedbackHistory] = useState<ManagerFeedbackRecord[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState(true);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Password Change Modal state
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const passwordDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(passwordDialogRef, closePasswordModal, passwordModalOpen);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  const [currentUserChallengeResults, setCurrentUserChallengeResults] = useState(loadCurrentCourseChallengeResults);

  useEffect(() => {
    const refresh = () => setCurrentUserChallengeResults(loadCurrentCourseChallengeResults());
    const unsubscribeChallenges = subscribeToChallengeResults(refresh);
    const unsubscribeCourse = subscribeActiveCourse(refresh);
    return () => {
      unsubscribeChallenges();
      unsubscribeCourse();
    };
  }, []);

  const [reportData, setReportData] = useState<ExecutiveReportData | null>(null);
  const [preparingReport, setPreparingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState("");

  function toggleModule(moduleId: string) {
    setExpandedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  }

  useEffect(() => {
    let active = true;

    listCollaborators()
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
          setUsersError("Não foi possível carregar a lista de colaboradores. Tente novamente mais tarde.");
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

  // Governance and War Room numbers of whoever is selected, read from the server (MySQL): the same from any
  // device. The result carries the key it was loaded for, so a stale answer is never shown for another person.
  const governanceUserId = selectedUser?.id ?? session.userId;
  const governanceKey = `${governanceUserId}:${session.userId}`;
  const [governanceRevision, setGovernanceRevision] = useState(0);
  const [governanceState, setGovernanceState] = useState<{
    key: string;
    revision: number;
    metrics: GovernanceMetrics | null;
  } | null>(null);

  // Another tab may audit a contract while this page is open.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === null || event.key === GOVERNANCE_AUDITS_STORAGE_KEY) {
        setGovernanceRevision((rev) => rev + 1);
      }
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    let active = true;

    loadGovernanceMetrics(governanceUserId, governanceUserId === session.userId)
      .then((metrics) => {
        if (active) {
          setGovernanceState({ key: governanceKey, revision: governanceRevision, metrics });
        }
      })
      .catch((error: unknown) => {
        console.error("[devlife] Não foi possível carregar as métricas de governança:", error);
        if (active) {
          setGovernanceState({ key: governanceKey, revision: governanceRevision, metrics: null });
        }
      });

    return () => {
      active = false;
    };
  }, [governanceUserId, governanceKey, governanceRevision, session.userId]);

  const governanceReady = governanceState !== null && governanceState.key === governanceKey;
  const governance = governanceReady ? governanceState.metrics : null;

  useEffect(() => {
    if (!selectedUser) {
      return;
    }

    let active = true;
    getUserProgress(selectedUser.id)
      .then((progress) => {
        if (active) setProgressState({ userId: selectedUser.id, revision: progressRevision, progress, error: progress === null });
      })
      .catch((error: unknown) => {
        console.error("[devlife] Não foi possível carregar o progresso do colaborador:", error);
        if (active) setProgressState({ userId: selectedUser.id, revision: progressRevision, progress: null, error: true });
      });

    return () => {
      active = false;
    };
  }, [selectedUser, progressRevision]);

  useEffect(() => {
    if (!selectedUser) return;
    let active = true;
    Promise.all([
      getManagerFeedback(selectedUser.id),
      getManagerFeedbackHistory(selectedUser.id),
    ]).then(([fb, history]) => {
      if (active) {
        setLastFeedback(fb);
        setFeedbackHistory(history);
        setFeedbackGoal(fb?.goal ?? "");
        setFeedbackNotes(fb?.notes ?? "");
        setFeedbackSprintTag(fb?.sprintTag ?? "");
        setFeedbackError(null);
      }
    }).catch((error: unknown) => {
      console.error("[devlife] Não foi possível carregar os direcionamentos:", error);
      if (active) setFeedbackError("Não foi possível carregar os direcionamentos deste colaborador.");
    });

    return () => {
      active = false;
    };
  }, [selectedUser]);

  async function refreshFeedbackForSelected() {
    if (!selectedUser) {
      return;
    }
    const [fb, history] = await Promise.all([
      getManagerFeedback(selectedUser.id),
      getManagerFeedbackHistory(selectedUser.id),
    ]);
    setLastFeedback(fb);
    setFeedbackHistory(history);
  }

  async function handleSaveFeedback(event: FormEvent) {
    event.preventDefault();
    if (!selectedUser) {
      return;
    }

    const trimmedGoal = feedbackGoal.trim();
    if (!trimmedGoal) {
      setFeedbackError("Informe a meta principal da sprint para o colaborador.");
      return;
    }

    setFeedbackError(null);
    setSavingFeedback(true);

    try {
      const saved = await saveManagerFeedback({
        studentId: selectedUser.id,
        goal: trimmedGoal,
        notes: feedbackNotes.trim(),
        sprintTag: feedbackSprintTag.trim(),
      });
      setLastFeedback(saved);
      await refreshFeedbackForSelected();
    } catch (error) {
      setFeedbackError(reportUserFailure(error));
    } finally {
      setSavingFeedback(false);
    }
  }

  async function handleToggleArchiveFeedback(
    item: ManagerFeedbackRecord,
    nextStatus: "ACTIVE" | "ARCHIVED",
  ) {
    try {
      await updateFeedbackStatus(item.id, nextStatus);
      await refreshFeedbackForSelected();
    } catch (error) {
      reportUserFailure(error);
    }
  }

  const canSavePassword =
    newPassword.trim().length >= 8 &&
    confirmPassword.trim().length >= 8 &&
    newPassword === confirmPassword;

  function closePasswordModal() {
    setPasswordModalOpen(false);
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError(null);
  }

  async function handleUpdatePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError(null);

    const trimmedNew = newPassword.trim();
    const trimmedConfirm = confirmPassword.trim();

    if (!trimmedNew || !trimmedConfirm) {
      setPasswordError("Preencha a nova senha e a confirmação antes de salvar.");
      return;
    }

    if (trimmedNew.length < 8) {
      setPasswordError("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }

    if (trimmedNew !== trimmedConfirm) {
      setPasswordError("A confirmação de senha não confere com a nova senha.");
      return;
    }

    setSavingPassword(true);
    try {
      await updateOwnPassword(session.userId, trimmedNew, trimmedConfirm);
      closePasswordModal();
    } catch (error) {
      setPasswordError(reportUserFailure(error));
    } finally {
      setSavingPassword(false);
    }
  }

  async function buildSelectedReport(): Promise<ExecutiveReportData> {
    if (!analytics.available) {
      throw new Error("A definição desta trilha não está disponível para gerar o relatório.");
    }

    return buildExecutiveReportData(selectedUser?.id ?? session.userId, {
      currentUserId: session.userId,
      collaboratorName,
      courseTitle: activeCourse.title,
      trail: {
        progressPercent: analytics.progressPercent,
        completedLessons: analytics.completedLessons,
        totalLessons: analytics.totalLessons,
        completedModules: analytics.completedModules,
        totalModules: analytics.totalModules,
        exerciseMasteryPercent: analytics.exerciseMasteryPercent,
        modules: analytics.modules.map((module) => ({
          id: module.id,
          title: module.title,
          completed: module.completed,
          total: module.total,
          percent: module.percent,
        })),
      },
      fetchVideoSeconds: () => getVideoStudySeconds(getCourseAnalyticsConceptIds(activeCourse)),
    });
  }

  async function handlePrintReport() {
    setReportError(null);
    setReportStatus("");
    setPreparingReport(true);
    try {
      const data = await buildSelectedReport();
      // The report must be in the DOM before the print dialog opens.
      flushSync(() => setReportData(data));
      window.print();
      setReportStatus("Relatório executivo enviado à janela de impressão.");
    } catch (error) {
      console.error("[devlife] Falha ao preparar o relatório executivo:", error);
      setReportError("Não foi possível preparar o relatório executivo. Tente novamente.");
    } finally {
      setPreparingReport(false);
    }
  }

  async function handleExportReport(format: "csv" | "json") {
    setReportError(null);
    setReportStatus("");
    setPreparingReport(true);
    try {
      const data = await buildSelectedReport();
      downloadExecutiveReport(data, format);
      setReportStatus(`Relatório ${format.toUpperCase()} exportado. Dados de contato e textos confidenciais de alinhamento não são incluídos.`);
    } catch (error) {
      console.error(`[devlife] Falha ao exportar relatório ${format}:`, error);
      setReportError(`Não foi possível exportar o relatório ${format.toUpperCase()}. Tente novamente.`);
    } finally {
      setPreparingReport(false);
    }
  }

  const analyticsUserId = selectedUser?.id;
  const selectedUserCourseId = selectedUser?.courseId;
  const selectedCourse = useMemo(
    () => analyticsUserId === session.userId
      ? getActiveCourse()
      : analyticsUserId
        ? getUserCourseIfAvailable(analyticsUserId, selectedUserCourseId)
        : getActiveCourse(),
    [analyticsUserId, selectedUserCourseId, session.userId],
  );
  const activeCourse = selectedCourse ?? getActiveCourse();
  const selectedChallengeResults =
    analyticsUserId === session.userId
      ? currentUserChallengeResults
      : EMPTY_CHALLENGE_RESULTS;
  const currentProgress = progressState && progressState.userId === analyticsUserId && progressState.revision === progressRevision
    ? progressState
    : null;
  const analytics = computeStudentAnalytics(
    currentProgress?.progress ?? null,
    analyticsUserId === session.userId,
    selectedCourse,
    selectedChallengeResults,
  );
  const collaboratorName = selectedUser ? fullName(selectedUser) : "Colaborador DevLife";
  const collaboratorHandle = selectedUser?.username ? `@${selectedUser.username}` : "";
  const collaboratorEmail = selectedUser?.email ?? "";
  const courseTitle = selectedCourse?.title ?? "Trilha indisponível neste dispositivo";
  const courseCategory = selectedCourse?.category ?? "Indisponível";

  const progressFormatted = analytics.progressPercent.toLocaleString("pt-BR", {
    minimumFractionDigits: analytics.progressPercent % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  });

  const masteryFormatted = analytics.exerciseMasteryPercent === null
    ? null
    : analytics.exerciseMasteryPercent.toLocaleString("pt-BR", {
        minimumFractionDigits: analytics.exerciseMasteryPercent % 1 === 0 ? 0 : 1,
        maximumFractionDigits: 1,
      });

  const trainingStatus = !analytics.available
    ? "Dados da trilha indisponíveis"
    : analytics.progressPercent >= 100
      ? "Formação Concluída"
      : analytics.completedLessons > 0
        ? "Em Capacitação Ativa"
        : "Não Iniciado";

  const kpis = [
    {
      label: "Aulas Concluídas / Total",
      value: analytics.available ? `${analytics.completedLessons} / ${analytics.totalLessons} aulas` : "Indisponível",
      detail: analytics.available
        ? `${analytics.completedLessons} de ${analytics.totalLessons} aulas finalizadas na trilha`
        : "A definição da trilha não está disponível neste dispositivo.",
      icon: GraduationCap,
    },
    {
      label: "Maturidade em Code Review & Boas Práticas",
      value: !analytics.available
        ? "Indisponível"
        : masteryFormatted === null
          ? "Sem tentativas"
          : `${masteryFormatted}% de assertividade`,
      detail: !analytics.available
        ? "As tentativas não podem ser relacionadas a uma trilha indisponível."
        : analytics.totalAttemptedChallenges === 0
          ? "Nenhum cenário de PR respondido até o momento"
          : `${analytics.completedChallengesCount} de ${analytics.totalAttemptedChallenges} cenários de PR analisados com sucesso`,
      icon: Target,
    },
    {
      label: "Módulos Concluídos / Total",
      value: analytics.available ? `${analytics.completedModules} / ${analytics.totalModules} módulos` : "Indisponível",
      detail: analytics.available
        ? "Módulos com 100% das aulas concluídas"
        : "O conteúdo deste curso não está disponível neste dispositivo.",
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
    <section className="manager-page">
      {session.role !== "MANAGER" && (
        <Breadcrumb
          items={[
            { label: "Plataforma", to: paths.platform },
            { label: "Visão de Gestão", to: paths.manager },
          ]}
        />
      )}

      <p className="manager-glossary-link">
        <Link to={paths.glossary}>
          <BookMarked size={15} aria-hidden="true" />
          Glossário do Aprendiz
        </Link>
        <span> — os termos técnicos que os colaboradores estudam, explicados em linguagem simples.</span>
      </p>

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
                  {collaboratorName} ({collaboratorEmail || "Sem e-mail"}) — {courseTitle}
                </option>
              ) : (
                users.map((user) => {
                  const userCourse = getUserCourseIfAvailable(user.id, user.courseId);
                  return (
                    <option key={user.id} value={user.id}>
                      {fullName(user)} ({user.email} · @{user.username}) — {userCourse?.title ?? "Trilha indisponível neste dispositivo"}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </section>
        {usersError && <p className="auth-form__error" role="alert">{usersError}</p>}
        {!loadingUsers && !usersError && users.length === 0 && (
          <p className="analytics-empty" role="status">
            Nenhum colaborador foi encontrado para acompanhamento. Atualize a lista ou consulte o administrador.
          </p>
        )}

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
                <span>Área: {courseCategory}</span>
                <span aria-hidden="true">·</span>
                <strong>Trilha ativa: {courseTitle}</strong>
              </p>
            </div>

            <div className="manager-hero__actions">
              <span className="manager-hero__status">
                <ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
                {trainingStatus}
              </span>

              {!isFirebaseMode() ? <Button
                variant="neutral"
                onClick={() => {
                  setPasswordError(null);
                  setNewPassword("");
                  setConfirmPassword("");
                  setPasswordModalOpen(true);
                }}
                className="manager-password-btn"
              >
                <KeyRound size={16} strokeWidth={1.8} aria-hidden="true" />
                Alterar Minha Senha
              </Button> : <span>Para alterar sua senha, use “Esqueci minha senha” na tela de entrada.</span>}

              <Button
                variant="primary"
                onClick={() => void handlePrintReport()}
                disabled={preparingReport || !analytics.available}
                className="manager-print-btn"
              >
                <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
                {preparingReport ? "Preparando relatório…" : "Imprimir Relatório Executivo (PDF)"}
              </Button>
              <Button
                variant="neutral"
                onClick={() => void handleExportReport("csv")}
                disabled={preparingReport || !analytics.available}
                className="manager-report-export-btn"
              >
                <Download size={16} aria-hidden="true" />
                Exportar CSV
              </Button>
              <Button
                variant="neutral"
                onClick={() => void handleExportReport("json")}
                disabled={preparingReport || !analytics.available}
                className="manager-report-export-btn"
              >
                <Download size={16} aria-hidden="true" />
                Exportar JSON
              </Button>
              {reportError && <p className="daily-incident__error" role="alert">{reportError}</p>}
              {reportStatus && <p className="manager-report-status" role="status" aria-live="polite">{reportStatus}</p>}
            </div>
          </div>

          <div className="manager-hero__progress">
            {analytics.available ? (
              <>
                <div className="manager-hero__progress-meta">
                  <span>Taxa de conclusão da formação ({courseTitle})</span>
                  <strong>{progressFormatted}%</strong>
                </div>
                <ProgressBar
                  value={Math.round(analytics.progressPercent)}
                  label={`Taxa de conclusão geral: ${progressFormatted}%`}
                />
              </>
            ) : (
              <p className="analytics-empty" role="status">
                {!currentProgress
                  ? "Carregando o progresso do colaborador…"
                  : currentProgress.error
                    ? "Não foi possível carregar o progresso. As métricas e os relatórios estão indisponíveis."
                    : "A trilha deste colaborador não está disponível neste dispositivo. As métricas e os relatórios ficam ocultos para evitar números incorretos."}
                {currentProgress?.error && (
                  <Button type="button" variant="neutral" onClick={() => setProgressRevision((value) => value + 1)}>
                    Tentar novamente
                  </Button>
                )}
              </p>
            )}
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

          <article className="analytics-kpi manager-kpi manager-governance" aria-labelledby="manager-governance-title">
            <span className="analytics-kpi__icon" aria-hidden="true">
              <FileCheck2 size={21} strokeWidth={2} />
            </span>
            <span className="analytics-kpi__label" id="manager-governance-title">Auditoria de APIs e contratos</span>
            {!governanceReady ? (
              <span className="analytics-kpi__detail" role="status">Carregando as métricas de governança…</span>
            ) : governance ? (
              <>
                <div className="manager-governance__metrics">
                  <div><strong>Auditor de Contratos OpenAPI</strong><span className="analytics-kpi__detail">
                    {governance.audits.auditedCount}/{governance.audits.totalCount} auditados · assertividade {governance.audits.accuracyPercent == null ? "sem dados" : `${governance.audits.accuracyPercent}%`}
                    {governance.activities ? ` · linter ${governance.activities.lintedCount}/${governance.audits.totalCount}` : " · linter indisponível"}
                  </span></div>
                </div>
                {governance.source === "local" && (
                  <span className="analytics-kpi__detail">
                    Servidor indisponível: exibindo o registro guardado neste navegador.
                  </span>
                )}
              </>
            ) : (
              <span className="analytics-kpi__detail" role="alert">
                Não foi possível carregar as métricas de governança deste colaborador agora. Tente novamente em instantes.
              </span>
            )}
            <p className="manager-governance__summary">
              Competências desenvolvidas: Auditoria de Kebab-case, Padrões REST, Timeouts de Upstream, Proteção de
              Credenciais OAuth2/mTLS e Isolamento de Escopos.
            </p>
          </article>
        </section>

        <section className="analytics-section" aria-labelledby="manager-competencies-title">
          <div className="analytics-section__heading">
            <div>
              <span className="analytics-section__eyebrow">MATRIZ DE COMPETÊNCIAS POR MÓDULO</span>
              <h2 id="manager-competencies-title">Mapeamento de Competências Técnicas</h2>
            </div>
            <span className="analytics-section__count">
              {analytics.available
                ? `${analytics.completedModules} de ${analytics.totalModules} módulos concluídos`
                : "Métricas indisponíveis"}
            </span>
          </div>

          {analytics.available ? (
            <div className="analytics-modules-grid manager-competencies-grid">
              {analytics.modules.map((module) => {
              const isCompleted = module.status === "COMPLETED";
              const isInProgress = module.status === "IN_PROGRESS";
              const isExpanded = Boolean(expandedModules[module.id]);

              return (
                <article
                  className={`analytics-module manager-module${isExpanded ? " manager-module--expanded" : ""}`}
                  key={module.id}
                >
                  <button
                    type="button"
                    className="manager-module__trigger"
                    aria-expanded={isExpanded}
                    aria-controls={`manager-module-lessons-${module.id}`}
                    onClick={() => toggleModule(module.id)}
                  >
                    <div className="analytics-module__header manager-module__header">
                      <h3>{module.title}</h3>
                      <div className="manager-module__badges">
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

                        <span className="manager-module__chevron" aria-hidden="true">
                          {isExpanded ? (
                            <ChevronUp size={16} strokeWidth={2} />
                          ) : (
                            <ChevronDown size={16} strokeWidth={2} />
                          )}
                        </span>
                      </div>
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
                  </button>

                  {isExpanded && (
                    <div
                      id={`manager-module-lessons-${module.id}`}
                      className="manager-module__lessons"
                      role="region"
                      aria-label={`Aulas do módulo ${module.title}`}
                    >
                      <ul className="manager-module__lessons-list">
                        {module.lessons.map((lesson) => {
                          const done = lesson.status === "COMPLETED";
                          return (
                            <li
                              key={lesson.id}
                              className={`manager-lesson-item ${
                                done
                                  ? "manager-lesson-item--completed"
                                  : "manager-lesson-item--pending"
                              }`}
                            >
                              <span className="manager-lesson-item__icon" aria-hidden="true">
                                {done ? (
                                  <CheckCircle2 size={15} strokeWidth={2} />
                                ) : (
                                  <Clock size={15} strokeWidth={1.8} />
                                )}
                              </span>
                              <span className="manager-lesson-item__title">
                                {String(lesson.order).padStart(2, "0")}. {lesson.title}
                              </span>
                              <div className="manager-lesson-item__badges">
                                <span
                                  className={`manager-lesson-item__challenge-badge ${
                                    lesson.exerciseValidated
                                      ? "manager-lesson-item__challenge-badge--validated"
                                      : "manager-lesson-item__challenge-badge--pending"
                                  }`}
                                >
                                  {lesson.exerciseValidated
                                    ? "✓ PR Aprovado"
                                    : "PR Pendente"}
                                </span>
                                <span className="manager-lesson-item__badge">
                                  {done ? "Concluída" : "Pendente"}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </article>
              );
              })}
            </div>
          ) : (
            <p className="analytics-empty" role="status">
              O curso associado ao colaborador não pode ser encontrado neste dispositivo. Nenhum dado de outra trilha é usado como substituto.
            </p>
          )}
        </section>

        <section
          className="analytics-section manager-feedback-section"
          aria-labelledby="manager-feedback-title"
        >
          <div className="analytics-section__heading">
            <div>
              <span className="analytics-section__eyebrow">ALINHAMENTO &amp; DIRECIONAMENTO</span>
              <h2 id="manager-feedback-title">Direcionamento &amp; Metas da Sprint</h2>
            </div>
            {lastFeedback?.updatedAt && (
              <span className="analytics-section__count">
                Último alinhamento:{" "}
                {new Date(lastFeedback.updatedAt).toLocaleDateString("pt-BR")}
              </span>
            )}
          </div>

          <form className="manager-feedback-card" onSubmit={handleSaveFeedback} noValidate>
            <div className="manager-feedback-card__grid">
              <div className="field">
                <label className="field__label" htmlFor="manager-feedback-goal">
                  Titulo ({collaboratorName})
                </label>
                <input
                  id="manager-feedback-goal"
                  className="field__input"
                  type="text"
                  placeholder="Ex.: revisar Tratamento de Exceções e concluir o módulo de JDBC"
                  value={feedbackGoal}
                  onChange={(event) => setFeedbackGoal(event.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="manager-feedback-notes">
                Assunto( conteudos a revisar, assuntos necessários etc...)
              </label>
              <textarea
                id="manager-feedback-notes"
                className="field__input course-modal__textarea"
                rows={3}
                placeholder="Revisar JFrame"
                value={feedbackNotes}
                onChange={(event) => setFeedbackNotes(event.target.value)}
              />
            </div>

            {feedbackError && (
              <p className="auth-form__error" role="alert">
                {feedbackError}
              </p>
            )}

            <div className="manager-feedback-card__actions">
              <Button type="submit" variant="primary" disabled={savingFeedback}>
                <MessageSquarePlus size={16} strokeWidth={1.8} aria-hidden="true" />
                {savingFeedback ? "Salvando direcionamento…" : "Salvar Direcionamento"}
              </Button>
            </div>
          </form>

          <div className="manager-history">
            <div className="manager-history__header">
              <div className="manager-history__title-wrap">
                <span className="manager-history__icon" aria-hidden="true">
                  <History size={17} strokeWidth={2} />
                </span>
                <div>
                  <h3 className="manager-history__title">Histórico de Alinhamentos (1:1)</h3>
                  <span className="manager-history__subtitle">
                    Registros de mentoria técnica, confirmação de leitura e respostas de {collaboratorName}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="manager-notes-toggle"
                aria-expanded={historyExpanded}
                onClick={() => setHistoryExpanded((prev) => !prev)}
              >
                <span>
                  {feedbackHistory.length}{" "}
                  {feedbackHistory.length === 1 ? "registro" : "registros"}
                </span>
                {historyExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
            </div>

            {historyExpanded && (
              <div className="manager-history__body">
                {feedbackHistory.length === 0 ? (
                  <p className="manager-history__empty">
                    Nenhum alinhamento registrado ainda para {collaboratorName}.
                  </p>
                ) : (
                  <ul className="manager-history__list" aria-label="Lista de alinhamentos anteriores">
                    {feedbackHistory.map((item) => {
                      const isRead = Boolean(item.studentAckAt);
                      const hasReply = Boolean(item.studentReply && item.studentReply.trim());
                      const isArchived = item.status === "ARCHIVED";

                      return (
                        <li
                          key={item.id}
                          className={`manager-history-item${isArchived ? " manager-history-item--archived" : ""}`}
                        >
                          <div className="manager-history-item__top">
                            <div className="manager-history-item__heading">
                              <div className="manager-history-item__badges">
                                {item.sprintTag && (
                                  <span className="home-leadership-card__sprint">
                                    {item.sprintTag}
                                  </span>
                                )}
                                <span
                                  className={`manager-history-item__status ${
                                    isRead
                                      ? "manager-history-item__status--read"
                                      : "manager-history-item__status--pending"
                                  }`}
                                >
                                  {isRead ? (
                                    <>
                                      <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                                      Lido em{" "}
                                      {new Date(item.studentAckAt!).toLocaleDateString("pt-BR")}
                                    </>
                                  ) : (
                                    <>
                                      <Clock size={13} strokeWidth={1.8} aria-hidden="true" />
                                      Pendente de leitura
                                    </>
                                  )}
                                </span>
                                {isArchived && (
                                  <span className="manager-history-item__archived-tag">
                                    Arquivado
                                  </span>
                                )}
                              </div>
                              <h4 className="manager-history-item__goal">{item.goal}</h4>
                            </div>

                            <div className="manager-history-item__meta">
                              <span>
                                {new Date(item.createdAt).toLocaleDateString("pt-BR")} · Por{" "}
                                {item.managerName}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="neutral"
                                onClick={() =>
                                  void handleToggleArchiveFeedback(
                                    item,
                                    isArchived ? "ACTIVE" : "ARCHIVED",
                                  )
                                }
                              >
                                {isArchived ? (
                                  <>
                                    <RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />
                                    Reativar
                                  </>
                                ) : (
                                  <>
                                    <Archive size={13} strokeWidth={1.8} aria-hidden="true" />
                                    Arquivar
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>

                          {item.notes && (
                            <p className="manager-history-item__notes">{item.notes}</p>
                          )}

                          {hasReply && (
                            <div className="manager-history-item__reply">
                              <span className="manager-history-item__reply-head">
                                <MessageSquareReply
                                  size={14}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                                Resposta / Dúvida de {collaboratorName}:
                              </span>
                              <p>{item.studentReply}</p>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {passwordModalOpen && (
        <div className="course-modal-overlay" role="presentation">
          <button
            type="button"
            className="course-modal-backdrop"
            aria-label="Fechar modal de senha"
            onClick={closePasswordModal}
          />
          <div
            ref={passwordDialogRef}
            className="course-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="manager-password-modal-title"
            tabIndex={-1}
          >
            <header className="course-modal__header">
              <div>
                <span className="eyebrow">Segurança da Conta</span>
                <h2 id="manager-password-modal-title" className="course-modal__title">
                  Alterar Minha Senha
                </h2>
              </div>

              <button
                type="button"
                className="course-modal__close"
                onClick={closePasswordModal}
                aria-label="Fechar"
              >
                <X size={18} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </header>

            <form
              className="course-modal__form"
              onSubmit={handleUpdatePassword}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !canSavePassword) {
                  event.preventDefault();
                }
              }}
              noValidate
            >
              <div className="field">
                <label className="field__label" htmlFor="manager-new-password">
                  Nova Senha
                </label>
                <div className="field__control">
                  <input
                    id="manager-new-password"
                    className="field__input"
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="off"
                    placeholder="Pelo menos 8 caracteres"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="field__toggle"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setShowNewPassword((v) => !v);
                    }}
                    aria-label={showNewPassword ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={showNewPassword}
                  >
                    {showNewPassword ? (
                      <EyeOff size={16} strokeWidth={1.6} />
                    ) : (
                      <Eye size={16} strokeWidth={1.6} />
                    )}
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="manager-confirm-password">
                  Confirmar Nova Senha
                </label>
                <div className="field__control">
                  <input
                    id="manager-confirm-password"
                    className="field__input"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="off"
                    placeholder="Repita a nova senha para habilitar o salvamento"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="field__toggle"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setShowConfirmPassword((v) => !v);
                    }}
                    aria-label={showConfirmPassword ? "Ocultar confirmação" : "Mostrar confirmação"}
                    aria-pressed={showConfirmPassword}
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={16} strokeWidth={1.6} />
                    ) : (
                      <Eye size={16} strokeWidth={1.6} />
                    )}
                  </button>
                </div>
                {newPassword.length > 0 && confirmPassword.length > 0 && newPassword !== confirmPassword && (
                  <p className="field__error" role="alert">
                    As senhas digitadas ainda não conferem.
                  </p>
                )}
              </div>

              {passwordError && (
                <p className="auth-form__error" role="alert">
                  {passwordError}
                </p>
              )}

              <div className="course-modal__actions">
                <Button
                  type="button"
                  variant="neutral"
                  onClick={closePasswordModal}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={savingPassword || !canSavePassword}
                >
                  {savingPassword ? "Atualizando…" : "Salvar e Confirmar Senha"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {reportData && <ExecutiveReport data={reportData} />}
    </section>
  );
}
