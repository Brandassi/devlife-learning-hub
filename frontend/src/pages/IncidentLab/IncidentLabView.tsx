import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Lightbulb,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { useShuffledOptions } from "../../hooks/useShuffledOptions";
import { Link } from "react-router-dom";
import GlossaryHighlighter from "../../components/glossary/GlossaryHighlighter";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import MeetingBridgeButton from "../../components/mentorship/MeetingBridgeButton";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import { paths } from "../../routes";
import { triggerLessonConfetti } from "../../services/celebrationService";
import { buildIncidentDraft } from "../../services/studyNotesBridge";
import {
  getIncidentResolutions,
  getDailyIncidentHistory,
  getDailyIncidentScenario,
  getDailyIncidentStreak,
  getIncidentDate,
  DAILY_INCIDENT_STREAK_KEY,
  INCIDENT_SCENARIOS,
  recordDailyIncident,
  recordIncidentDiagnosis,
  subscribeToIncidentLab,
} from "../../services/incidentLabService";
import type {
  IncidentLevel,
  IncidentOption,
  IncidentScenario,
  StoredIncidentResolution,
} from "../../services/incidentLabService";

const EMPTY_RESOLUTIONS: Record<string, StoredIncidentResolution> = {};

const SEVERITY_META: Record<IncidentScenario["severity"], { badgeClass: string }> = {
  "P1 - CRÍTICO": {
    badgeClass: "incident-severity--critical",
  },
  "P2 - ALTO": {
    badgeClass: "incident-severity--high",
  },
  "P3 - MÉDIO": {
    badgeClass: "incident-severity--medium",
  },
};

type DifficultyFilter = "TODAY" | "ALL" | "BÁSICO" | "AVANÇADO";

function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function IncidentLabView() {
  const resolutions = useSyncExternalStore(
    subscribeToIncidentLab,
    getIncidentResolutions,
    () => EMPTY_RESOLUTIONS,
  );

  const [today, setToday] = useState(() => getIncidentDate());
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>("ALL");
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [moduleFilter, setModuleFilter] = useState("ALL");
  const [dailyHistory, setDailyHistory] = useState<Record<string, string>>({});
  const dailyScenario = getDailyIncidentScenario(new Date(`${today}T00:00:00Z`), dailyHistory);
  const [dailyError, setDailyError] = useState("");
  useEffect(() => {
    function refreshHistory() {
      try {
        setDailyHistory(getDailyIncidentHistory());
        setDailyError("");
      } catch (error) {
        console.error("[devlife] Falha ao carregar o histórico de resoluções diárias:", error);
        setDailyError("Não foi possível carregar o histórico de resoluções diárias neste navegador.");
      }
    }
    refreshHistory();
    const timer = window.setInterval(() => {
      const currentDay = getIncidentDate();
      if (currentDay !== today) {
        setDifficultyFilter("ALL");
        setToday(currentDay);
      }
    }, 30_000);
    function handleStorage(event: StorageEvent) {
      if (event.key === DAILY_INCIDENT_STREAK_KEY || event.key === null) refreshHistory();
    }
    window.addEventListener("storage", handleStorage);
    // Days that arrive from the server (a streak built on another device) show up without reloading.
    const stopListening = subscribeToIncidentLab(refreshHistory);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", handleStorage);
      stopListening();
    };
  }, [today]);

  const [selectedId, setSelectedId] = useState<string>(() => getDailyIncidentScenario().id);
  const [revealedHintCount, setRevealedHintCount] = useState(0);
  const activeScenario = useMemo(
    () => INCIDENT_SCENARIOS.find((s) => s.id === selectedId) ?? INCIDENT_SCENARIOS[0],
    [selectedId],
  );

  // The hypotheses come in a different order each time a ticket is opened or retried; the answer is the option id.
  const [optionRound, setOptionRound] = useState(0);
  const placedOptions = useShuffledOptions(activeScenario.options, `${activeScenario.id}:${optionRound}`);

  const storedForActive = resolutions[activeScenario.id];
  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    () => storedForActive?.selectedOptionId ?? "",
  );
  const [validatedOption, setValidatedOption] = useState<IncidentOption | null>(() => {
    if (!storedForActive?.resolved) {
      return null;
    }
    return (
      activeScenario.options.find((o) => o.id === storedForActive.selectedOptionId) ??
      activeScenario.options.find((o) => o.isRootCause) ??
      null
    );
  });
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copyError, setCopyError] = useState("");
  const filteredScenarios = useMemo(
    () =>
      INCIDENT_SCENARIOS.filter((scenario) => {
        const search = normalizeSearch(query.trim());
        if (search && ![scenario.ticketNumber, scenario.title, scenario.serviceName, scenario.simpleContext, scenario.relatedPlaybookModule]
          .some((value) => normalizeSearch(value).includes(search))) return false;
        if (severityFilter !== "ALL" && scenario.severity !== severityFilter) return false;
        if (moduleFilter !== "ALL" && scenario.relatedPlaybookModule !== moduleFilter) return false;
        if (difficultyFilter === "TODAY") {
          return scenario.id === dailyScenario.id;
        }
        if (difficultyFilter === "ALL") {
          return true;
        }
        if (difficultyFilter === "BÁSICO") {
          return scenario.level === "BÁSICO";
        }
        return scenario.level !== "BÁSICO";
      }),
    [difficultyFilter, dailyScenario.id, query, severityFilter, moduleFilter],
  );

  function handleSelectScenario(scenario: IncidentScenario) {
    setSelectedId(scenario.id);
    setRevealedHintCount(0);
    const saved = resolutions[scenario.id];
    setSelectedOptionId(saved?.selectedOptionId ?? "");
    if (saved?.resolved) {
      setValidatedOption(
        scenario.options.find((o) => o.id === saved.selectedOptionId) ??
          scenario.options.find((o) => o.isRootCause) ??
          null,
      );
    } else {
      setValidatedOption(null);
    }
    setCopiedPrompt(false);
    setCopyError("");
  }

  function handleValidateDiagnosis(event: FormEvent) {
    event.preventDefault();
    if (!selectedOptionId) {
      return;
    }

    const outcome = recordIncidentDiagnosis(activeScenario.id, selectedOptionId);
    if (!outcome) {
      return;
    }

    setValidatedOption(outcome.option);
    if (outcome.option.isRootCause) {
      setRevealedHintCount(0);
      const currentDate = new Date();
      if (activeScenario.id === getDailyIncidentScenario(currentDate, dailyHistory).id) {
        try {
          recordDailyIncident(activeScenario.id, currentDate);
          setDailyHistory(getDailyIncidentHistory());
          setDailyError("");
        } catch (error) {
          console.error("[devlife] Falha ao salvar a resolução diária:", error);
          setDailyError("Não foi possível salvar a resolução diária. Verifique o armazenamento do navegador e tente novamente.");
        }
      }
      triggerLessonConfetti();
    }
  }

  function handleRetry() {
    setOptionRound((value) => value + 1);
    setValidatedOption(null);
    setSelectedOptionId("");
  }

  async function copyToClipboard(text: string, setCopied: (copied: boolean) => void) {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("A cópia não está disponível neste navegador.");
      }
      await navigator.clipboard.writeText(text);
      setCopyError("");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      setCopyError(
        error instanceof Error
          ? error.message
          : "Não foi possível copiar. Selecione e copie o texto manualmente.",
      );
    }
  }

  function handleCopyPrompt() {
    void copyToClipboard(activeScenario.aiPromptTemplate, setCopiedPrompt);
  }

  const resolvedCount = useMemo(
    () => INCIDENT_SCENARIOS.filter((s) => resolutions[s.id]?.resolved).length,
    [resolutions],
  );
  const totalScenarios = INCIDENT_SCENARIOS.length;
  const resolvedPercent =
    totalScenarios === 0 ? 0 : Math.round((resolvedCount / totalScenarios) * 100);

  const logLines = useMemo(
    () => activeScenario.rawLogSnippet.trim().split("\n"),
    [activeScenario.rawLogSnippet],
  );
  const isResolved = validatedOption?.isRootCause === true;
  const isWrong = validatedOption !== null && !validatedOption.isRootCause;
  const severityMeta = SEVERITY_META[activeScenario.severity];
  const dailyResolved = dailyHistory[today] === dailyScenario.id;
  const streak = getDailyIncidentStreak(dailyHistory, new Date(`${today}T00:00:00Z`));

  function loadDailyScenario() {
    setQuery("");
    setSeverityFilter("ALL");
    setModuleFilter("ALL");
    setDifficultyFilter("TODAY");
    handleSelectScenario(dailyScenario);
    if (!dailyResolved) {
      setSelectedOptionId("");
      setValidatedOption(null);
    }
  }

  function handleFilterChange(filter: DifficultyFilter) {
    if (filter === "ALL" || filter === difficultyFilter) {
      setDifficultyFilter("ALL");
      return;
    }

    if (filter === "TODAY") {
      loadDailyScenario();
      return;
    }

    setDifficultyFilter(filter);
    if (activeScenario.level !== filter) {
      const firstMatch = INCIDENT_SCENARIOS.find((scenario) => scenario.level === filter);
      if (firstMatch) {
        handleSelectScenario(firstMatch);
      }
    }
  }

  function levelLabel(level: IncidentLevel): string {
    if (level === "BÁSICO") {
      return "Básico · Iniciante";
    }
    return level === "INTERMEDIÁRIO" ? "Intermediário" : "Avançado";
  }

  return (
    <div className="incident-lab-page">
      <Breadcrumb
        items={[
          { label: "Início", to: paths.home },
          { label: "Simulador de Incidentes", to: paths.incidents },
        ]}
      />

      <section className="daily-incident" aria-labelledby="daily-incident-title">
        <div>
          <span className="daily-incident__badge"><Siren size={14} aria-hidden="true" /> Chamado do dia · UTC</span>
          <h2 id="daily-incident-title">
            Chamado Prioritário do Dia — {new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "long", timeZone: "UTC",
            }).format(new Date(`${today}T00:00:00Z`))}
          </h2>
          <p>{dailyScenario.ticketNumber} · {dailyScenario.title}</p>
          <p><strong>Sequência de dias resolvidos: {streak}</strong> · {dailyResolved ? "Chamado de hoje mitigado" : "Chamado de hoje pendente"}</p>
        </div>
        <Button type="button" variant="primary" size="sm" onClick={loadDailyScenario}>
          <Siren size={15} aria-hidden="true" /> Acessar chamado de hoje
        </Button>
      </section>
      {dailyError && <p className="daily-incident__error" role="alert">{dailyError}</p>}

      <header className="playbook-hero incident-hero">
        <div className="playbook-hero__top">
          <div className="playbook-hero__title-block">
            <span className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <Siren size={14} aria-hidden="true" />
              War Room Lab · Observabilidade & Sustentação N3
            </span>
            <h1 className="page-title" style={{ marginTop: "6px", marginBottom: "8px" }}>
              Simulador de Incidentes em Produção
            </h1>
            <p className="page-subtitle" style={{ marginBottom: 0 }}>
              Investigue chamados críticos da operação, inspecione a stack trace real no terminal de
              logs e identifique a causa raiz antes de aplicar o hotfix.
            </p>
          </div>

          <div className="playbook-hero__counter">
            <span className="playbook-hero__counter-badge">
              <Activity size={15} strokeWidth={2} aria-hidden="true" />
              {resolvedCount} / {totalScenarios} incidentes mitigados
            </span>
            <span className="playbook-hero__counter-sub">
              Taxa de resolução de chamados: {resolvedPercent}%
            </span>
            <ProgressBar
              value={resolvedPercent}
              label={`Incidentes resolvidos: ${resolvedCount} de ${totalScenarios}`}
            />
          </div>
        </div>
      </header>

      <div className="incident-master-detail">
      <aside className="incident-sidebar" aria-label="Catálogo de incidentes">
      <section className="incident-filter incident-filter--sidebar" aria-label="Filtrar chamados">
        <label htmlFor="incident-search">Buscar por palavra-chave</label>
        <input id="incident-search" className="incident-sidebar__input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Título, serviço ou chamado" />
        <label htmlFor="incident-severity-filter">Severidade</label>
        <select id="incident-severity-filter" className="incident-sidebar__input" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}>
          <option value="ALL">Todas as severidades</option>
          {Object.keys(SEVERITY_META).map((severity) => <option key={severity} value={severity}>{severity}</option>)}
        </select>
        <label htmlFor="incident-module-filter">Módulo</label>
        <select id="incident-module-filter" className="incident-sidebar__input" value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)}>
          <option value="ALL">Todos os módulos</option>
          {[...new Set(INCIDENT_SCENARIOS.map((scenario) => scenario.relatedPlaybookModule))].sort().map((module) => <option key={module} value={module}>{module}</option>)}
        </select>
        <span className="incident-filter__label">Chamados</span>
        <div className="incident-filter__controls" role="group" aria-label="Dificuldade">
          {([
            ["TODAY", "Chamado de Hoje"],
            ["ALL", "Todos os Chamados"],
            ["BÁSICO", "Básicos"],
            ["AVANÇADO", "Avançados"],
          ] as const).map(([filter, label]) => (
            <button
              key={filter}
              type="button"
              className={`incident-filter__button${
                difficultyFilter === filter ? " incident-filter__button--active" : ""
              }`}
              aria-pressed={difficultyFilter === filter}
              onClick={() => handleFilterChange(filter)}
            >
              {label}
            </button>
          ))}
          {(difficultyFilter !== "ALL" || query || severityFilter !== "ALL" || moduleFilter !== "ALL") && (
            <button
              type="button"
              className="incident-filter__clear"
              onClick={() => { setDifficultyFilter("ALL"); setQuery(""); setSeverityFilter("ALL"); setModuleFilter("ALL"); }}
            >
              Limpar Filtros
            </button>
          )}
        </div>
      </section>

      <section aria-label="Fila de Chamados de Produção" className="incident-tickets-grid">
        {filteredScenarios.length === 0 && <p>Nenhum chamado corresponde aos filtros.</p>}
        {filteredScenarios.map((scenario) => {
          const isCurrent = scenario.id === activeScenario.id;
          const isTicketSolved = Boolean(resolutions[scenario.id]?.resolved);
          const meta = SEVERITY_META[scenario.severity];

          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => handleSelectScenario(scenario)}
              className={`incident-ticket-btn${isCurrent ? " incident-ticket-btn--active" : ""}${
                isTicketSolved ? " incident-ticket-btn--solved" : ""
              }`}
              aria-pressed={isCurrent}
            >
              <div className="incident-ticket-btn__top">
                <span className="incident-ticket-btn__number">{scenario.ticketNumber}</span>
                <span className={`incident-severity ${meta.badgeClass}`}>
                  {scenario.severity}
                </span>
              </div>

              <strong className="incident-ticket-btn__title">{scenario.title}</strong>
              <span className="incident-level">{levelLabel(scenario.level)}</span>
              <span className="incident-level">Módulo: {scenario.relatedPlaybookModule}</span>

              <div className="incident-ticket-btn__footer">
                <span className="incident-ticket-btn__service">{scenario.serviceName}</span>
                <span
                  className={`incident-ticket-btn__status ${
                    isTicketSolved
                      ? "incident-ticket-btn__status--solved"
                      : "incident-ticket-btn__status--open"
                  }`}
                >
                  {isTicketSolved ? (
                    <>
                      <CheckCircle2 size={12} strokeWidth={2.2} aria-hidden="true" />
                      Mitigado
                    </>
                  ) : (
                    <>
                      <Flame size={12} strokeWidth={2} aria-hidden="true" />
                      Em Aberto
                    </>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </section>
      </aside>

      <Card>
        <article className="incident-workspace" aria-labelledby="incident-active-title">
          <div className="lesson-challenge__header">
            <div className="lesson-challenge__title-group">
              <div className="lesson-challenge__badges-row">
                <span className="incident-ticket-tag">
                  <Terminal size={13} strokeWidth={2} aria-hidden="true" />
                  Chamado {activeScenario.ticketNumber}
                </span>
                <span className={`incident-severity ${severityMeta.badgeClass}`}>
                  {activeScenario.severity}
                </span>
                <span className="incident-level">{levelLabel(activeScenario.level)}</span>
                <span className="lesson-challenge__branch-badge">
                  serviço: {activeScenario.serviceName}
                </span>
              </div>

              <h2 id="incident-active-title" className="card-title">
                {activeScenario.title}
              </h2>
              <p className="incident-workspace__context"><GlossaryHighlighter text={activeScenario.simpleContext} /></p>
            </div>

            {isResolved && (
              <span className="chip lesson-challenge__mastery-chip celebrate-pop">
                <ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
                [Incidente Mitigado]
              </span>
            )}

            {isWrong && (
              <span className="chip lesson-challenge__changes-chip celebrate-pop">
                <ShieldAlert size={15} strokeWidth={2} aria-hidden="true" />
                [Hipótese Descartada]
              </span>
            )}
          </div>

          <aside className="incident-governance" aria-label="Regra de Governança de APIs Aplicada">
            <div className="incident-governance__title">
              <ShieldCheck size={17} aria-hidden="true" />
              <strong>Regra de Governança de APIs Aplicada</strong>
            </div>
            <p><GlossaryHighlighter text={activeScenario.governanceRule} /></p>
          </aside>

          <section className="incident-learning-card" aria-labelledby="incident-learning-title">
            <div className="incident-learning-card__heading">
              <BookOpenCheck size={18} aria-hidden="true" />
              <h3 id="incident-learning-title">Onde Aprender a Teoria</h3>
            </div>
            <div className="incident-learning-card__actions">
              {activeScenario.recommendedConceptId && (
                <Link
                  className="btn btn--primary btn--sm"
                  to={paths.concept(activeScenario.recommendedConceptId)}
                >
                  <PlayCircle size={15} aria-hidden="true" />
                  Assistir Aula Recomendada
                  {activeScenario.recommendedConceptTitle
                    ? `: ${activeScenario.recommendedConceptTitle}`
                    : ""}
                </Link>
              )}
              <Link className="btn btn--neutral btn--sm" to={paths.playbook}>
                <BookOpenCheck size={15} aria-hidden="true" />
                Consultar Regra no Playbook
              </Link>
            </div>
          </section>

          {activeScenario.payloadSnippet && (
            <details className="incident-payload">
              <summary className="incident-payload__summary">
                <span>Inspecionar Chamada HTTP (Payload &amp; Headers)</span>
                <span className="incident-payload__method">
                  {activeScenario.payloadSnippet.method}
                </span>
                <code>{activeScenario.payloadSnippet.endpoint}</code>
              </summary>
              <div className="incident-payload__content">
                <div className="incident-payload__exchange">
                  <section className="incident-payload__block">
                    <h4>Requisição · Headers</h4>
                    <AccessibleCodeBlock
                      codeText={JSON.stringify(activeScenario.payloadSnippet.headers, null, 2)}
                      label="Cabeçalhos da requisição"
                    >
                      <pre tabIndex={0} aria-label="Cabeçalhos da requisição">
                        <code>{JSON.stringify(activeScenario.payloadSnippet.headers, null, 2)}</code>
                      </pre>
                    </AccessibleCodeBlock>
                  </section>

                  {activeScenario.payloadSnippet.requestBody && (
                    <section className="incident-payload__block">
                      <h4>Requisição · Body JSON</h4>
                      <AccessibleCodeBlock codeText={activeScenario.payloadSnippet.requestBody} label="Corpo JSON da requisição">
                        <pre tabIndex={0} aria-label="Corpo JSON da requisição">
                          <code>{activeScenario.payloadSnippet.requestBody}</code>
                        </pre>
                      </AccessibleCodeBlock>
                    </section>
                  )}

                  <section className="incident-payload__block">
                    <h4>
                      Resposta · HTTP {activeScenario.payloadSnippet.responseStatus}
                    </h4>
                    {activeScenario.payloadSnippet.responseHeaders && (
                      <div className="incident-payload__response-headers">
                        <h5>Headers</h5>
                        <AccessibleCodeBlock
                          codeText={JSON.stringify(activeScenario.payloadSnippet.responseHeaders, null, 2)}
                          label="Cabeçalhos da resposta"
                        >
                          <pre tabIndex={0} aria-label="Cabeçalhos da resposta">
                            <code>
                              {JSON.stringify(
                                activeScenario.payloadSnippet.responseHeaders,
                                null,
                                2,
                              )}
                            </code>
                          </pre>
                        </AccessibleCodeBlock>
                      </div>
                    )}
                    <h5>Body JSON</h5>
                    <AccessibleCodeBlock codeText={activeScenario.payloadSnippet.responseBody} label="Corpo JSON da resposta">
                      <pre tabIndex={0} aria-label="Corpo JSON da resposta">
                        <code>{activeScenario.payloadSnippet.responseBody}</code>
                      </pre>
                    </AccessibleCodeBlock>
                  </section>
                </div>
              </div>
            </details>
          )}

          <div
            className="lesson-challenge__code-window incident-log-window"
            aria-label={`Stack trace do chamado ${activeScenario.ticketNumber}`}
          >
            <div className="lesson-challenge__code-topbar">
              <div className="lesson-challenge__window-dots" aria-hidden="true">
                <span className="dot dot--red" />
                <span className="dot dot--yellow" />
                <span className="dot dot--green" />
              </div>
              <span className="lesson-challenge__file-path">
                /var/log/devlife/{activeScenario.serviceName}/error.log
              </span>
              <span className="lesson-challenge__lang-tag">Stack Trace · JVM</span>
            </div>

            <AccessibleCodeBlock codeText={logLines.join("\n")} label={`Log de erro do chamado ${activeScenario.ticketNumber}`}>
            <div className="incident-log-lines" role="region" aria-label={`Linhas do log de erro do chamado ${activeScenario.ticketNumber}`} tabIndex={0}>
              {logLines.map((line, idx) => {
                const isCulprit = line.includes(activeScenario.culpritLineFragment);
                return (
                  <div
                    key={`${activeScenario.id}-log-${idx + 1}`}
                    className={`incident-log-line${
                      isCulprit ? " incident-log-line--culprit" : ""
                    }`}
                  >
                    <span className="incident-log-line__num" aria-hidden="true">
                      {idx + 1}
                    </span>
                    <code className="incident-log-line__text">{line}</code>
                    {isCulprit && (
                      <span className="incident-log-line__badge">
                        <AlertTriangle size={11} aria-hidden="true" />
                        Linha Causadora
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            </AccessibleCodeBlock>
          </div>

          <aside className="incident-ai-card" aria-labelledby="incident-ai-title">
            <div className="incident-ai-card__content">
              <div className="incident-ai-card__title">
                <Sparkles size={18} aria-hidden="true" />
                <h3 id="incident-ai-title">Como Pedir Ajuda à IA</h3>
              </div>
              <p>
                Copie o contexto e os logs deste chamado e cole no Copilot. Peça para explicar
                a causa em português simples, sugerir uma correção e indicar como testá-la.
                Use a resposta como apoio e confira as recomendações com a equipe.
              </p>
            </div>
            <Button
              type="button"
              variant={copiedPrompt ? "primary" : "neutral"}
              size="sm"
              onClick={handleCopyPrompt}
            >
              {copiedPrompt ? (
                <>
                  <Check size={14} aria-hidden="true" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  Copiar Prompt para a IA
                </>
              )}
            </Button>
          </aside>
          {copyError && (
            <p className="incident-copy-error" role="alert">
              {copyError}
            </p>
          )}

          <form className="lesson-challenge__form" onSubmit={handleValidateDiagnosis}>
            <p className="lesson-challenge__question"><GlossaryHighlighter text={activeScenario.question} /></p>

            <div className="incident-hints">
              <Button
                type="button"
                variant="neutral"
                size="sm"
                disabled={isResolved || revealedHintCount >= activeScenario.hints.length}
                onClick={() => setRevealedHintCount((count) => Math.min(count + 1, activeScenario.hints.length))}
              >
                <Lightbulb size={15} aria-hidden="true" />
                Precisa de uma pista? (Pista {Math.min(revealedHintCount + 1, activeScenario.hints.length)} de {activeScenario.hints.length})
              </Button>
              {revealedHintCount > 0 && (
                <div className="incident-hint-box" aria-live="polite" aria-relevant="additions text">
                  {activeScenario.hints.slice(0, revealedHintCount).map((hint, index) => (
                    <p className="incident-hint-box__item" key={`${activeScenario.id}-hint-${index + 1}`}>
                      <strong>Pista {index + 1}:</strong> <GlossaryHighlighter text={hint} />
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div
              className="lesson-challenge__options"
              role="radiogroup"
              aria-label="Hipóteses de diagnóstico de causa raiz"
            >
              {placedOptions.map(({ value: option }, index) => {
                const isSelected = selectedOptionId === option.id;
                const optionLetter = String.fromCharCode(65 + index);
                let stateClass = "";
                if (validatedOption && isSelected) {
                  stateClass = option.isRootCause
                    ? " field__option--correct"
                    : " field__option--wrong";
                } else if (isSelected) {
                  stateClass = " field__option--selected";
                }

                return (
                  <label
                    key={option.id}
                    className={`field__option lesson-challenge__option${stateClass}`}
                  >
                    <input
                      type="radio"
                      name={`incident-${activeScenario.id}`}
                      value={option.id}
                      checked={isSelected}
                      disabled={isResolved}
                      onChange={() => {
                        setSelectedOptionId(option.id);
                        if (isWrong) {
                          setValidatedOption(null);
                        }
                      }}
                    />
                    <span className="lesson-challenge__option-badge" aria-hidden="true">
                      {optionLetter}
                    </span>
                    <div className="lesson-challenge__option-content">
                      <span className="lesson-challenge__option-label">
                        Hipótese Técnica #{index + 1}:
                      </span>{" "}
                      <span className="lesson-challenge__option-body">{option.text}</span>
                    </div>
                  </label>
                );
              })}
            </div>

            {validatedOption && (
              <div
                className={`lesson-challenge__feedback ${
                  isResolved
                    ? "lesson-challenge__feedback--correct celebrate-pop"
                    : "lesson-challenge__feedback--wrong"
                }`}
                role="status"
              >
                <div className="lesson-challenge__feedback-title">
                  {isResolved ? (
                    <>
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <strong>Causa Raiz Confirmada! Veja o Post-Mortem e o Hotfix:</strong>
                    </>
                  ) : (
                    <>
                      <AlertCircle size={16} aria-hidden="true" />
                      <strong>Esta hipótese não explica a stack trace — analise o parecer:</strong>
                    </>
                  )}
                </div>
                <p className="lesson-challenge__feedback-text"><GlossaryHighlighter text={validatedOption.explanation} /></p>
              </div>
            )}

            {isResolved && (
              <div className="incident-hotfix-box celebrate-pop">
                <div className="playbook-snippet-head">
                  <div className="incident-hotfix-box__title">
                    <Wrench size={15} aria-hidden="true" />
                    <strong>Hotfix Recomendado para Produção</strong>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <Link to={paths.playbook} className="btn btn--neutral btn--sm">
                      <BookOpenCheck size={14} aria-hidden="true" />
                      Ver capítulo no Playbook
                    </Link>
                  </div>
                </div>

                <AccessibleCodeBlock codeText={activeScenario.recommendedFix} label="Hotfix recomendado">
                  <pre className="playbook-diff-pane__code incident-hotfix-box__code" tabIndex={0} aria-label="Código do hotfix recomendado">
                    <code>{activeScenario.recommendedFix}</code>
                  </pre>
                </AccessibleCodeBlock>
              </div>
            )}

            <div className="lesson-challenge__actions">
              <MeetingBridgeButton
                label="Levar para 1:1"
                buildDraft={() =>
                  buildIncidentDraft(
                    activeScenario,
                    activeScenario.options.find((option) => option.id === selectedOptionId)?.text,
                  )
                }
              />
              {!isResolved ? (
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!selectedOptionId}
                >
                  <Siren size={15} strokeWidth={2} aria-hidden="true" />
                  Confirmar Diagnóstico
                </Button>
              ) : (
                <Button type="button" variant="neutral" size="sm" onClick={handleRetry}>
                  <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
                  Simular chamado novamente
                </Button>
              )}
            </div>
          </form>
        </article>
      </Card>
      </div>
    </div>
  );
}
