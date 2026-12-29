import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import { useShuffledOptions } from "../../hooks/useShuffledOptions";
import { paths } from "../../routes";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  DAILY_INCIDENT_STREAK_KEY,
  filterIncidentScenarios,
  getDailyIncidentHistory,
  getDailyIncidentScenario,
  getDailyIncidentScenarioForDay,
  getDailyIncidentStreak,
  getIncidentDate,
  getIncidentResolutions,
  INCIDENT_SCENARIOS,
  recordDailyIncident,
  recordIncidentDiagnosis,
  subscribeToIncidentLab,
  syncIncidentResolutions,
  updateIncidentSearchParams,
} from "../../services/incidentLabService";
import type {
  IncidentDifficultyFilter,
  IncidentOption,
  IncidentScenario,
} from "../../services/incidentLabService";
import IncidentCommandBar from "./components/IncidentCommandBar";
import IncidentDiagnosisPanel from "./components/IncidentDiagnosisPanel";
import IncidentHttpInspector from "./components/IncidentHttpInspector";
import IncidentLogViewer from "./components/IncidentLogViewer";
import IncidentPostMortem from "./components/IncidentPostMortem";
import IncidentQueueSidebar from "./components/IncidentQueueSidebar";
import IncidentTelemetryStrip from "./components/IncidentTelemetryStrip";
import { SEVERITY_META } from "./components/incidentLabUi";

const DIFFICULTY_FILTERS: readonly IncidentDifficultyFilter[] = ["TODAY", "ALL", "BÁSICO", "AVANÇADO"];

function findScenarioByParam(rawParam: string | null): IncidentScenario | undefined {
  if (!rawParam) return undefined;
  const normalized = rawParam.trim().toLowerCase();
  if (!normalized) return undefined;
  return INCIDENT_SCENARIOS.find(
    (scenario) =>
      scenario.id.toLowerCase() === normalized ||
      scenario.ticketNumber.toLowerCase() === normalized,
  );
}

export default function IncidentLabView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const updateSearchParams = useCallback((updates: Record<string, string | null>) => {
    setSearchParams((current) => updateIncidentSearchParams(current, updates), { replace: true });
  }, [setSearchParams]);
  const resolutions = useSyncExternalStore(
    subscribeToIncidentLab,
    getIncidentResolutions,
    getIncidentResolutions,
  );

  const [today, setToday] = useState(() => getIncidentDate());
  const [dailyHistory, setDailyHistory] = useState<Record<string, string>>({});
  const dailyScenario = getDailyIncidentScenarioForDay(today, dailyHistory);
  const query = searchParams.get("q") ?? "";
  const rawDifficulty = searchParams.get("nivel") as IncidentDifficultyFilter | null;
  const difficultyFilter =
    rawDifficulty && DIFFICULTY_FILTERS.includes(rawDifficulty) ? rawDifficulty : "ALL";
  const rawSeverity = searchParams.get("severidade");
  const severityFilter =
    rawSeverity && Object.hasOwn(SEVERITY_META, rawSeverity) ? rawSeverity : "ALL";
  const rawModule = searchParams.get("modulo");
  const availableModules = useMemo(
    () => [...new Set(INCIDENT_SCENARIOS.map((scenario) => scenario.relatedPlaybookModule))],
    [],
  );
  const moduleFilter =
    rawModule && availableModules.includes(rawModule) ? rawModule : "ALL";
  const rawScenarioId = searchParams.get("incidente");
  const matchedScenarioFromParam = useMemo(
    () => findScenarioByParam(rawScenarioId),
    [rawScenarioId],
  );
  const filteredScenarios = useMemo(
    () =>
      filterIncidentScenarios(INCIDENT_SCENARIOS, {
        query,
        severity: severityFilter,
        module: moduleFilter,
        difficulty: difficultyFilter,
        dailyScenarioId: dailyScenario.id,
      }),
    [difficultyFilter, dailyScenario.id, query, severityFilter, moduleFilter],
  );

  const activeScenario = useMemo(
    () => matchedScenarioFromParam ?? filteredScenarios[0] ?? dailyScenario ?? INCIDENT_SCENARIOS[0],
    [dailyScenario, filteredScenarios, matchedScenarioFromParam],
  );
  const isScenarioSelected = matchedScenarioFromParam !== undefined;
  const selectedTicketId = isScenarioSelected ? activeScenario.id : null;

  const [dailyError, setDailyError] = useState("");
  useEffect(() => {
    void syncIncidentResolutions();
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
        updateSearchParams({ nivel: null });
        setToday(currentDay);
      }
    }, 30_000);
    function handleStorage(event: StorageEvent) {
      if (event.key === DAILY_INCIDENT_STREAK_KEY || event.key === null) refreshHistory();
    }
    window.addEventListener("storage", handleStorage);
    const stopListening = subscribeToIncidentLab(refreshHistory);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", handleStorage);
      stopListening();
    };
  }, [today, updateSearchParams]);

  const [revealedHintCount, setRevealedHintCount] = useState(0);
  const [optionRound, setOptionRound] = useState(0);
  const placedOptions = useShuffledOptions(
    activeScenario.options,
    `${activeScenario.id}:${optionRound}`,
  );

  const storedForActive = resolutions[activeScenario.id];
  const [attemptState, setAttemptState] = useState<{
    scenarioId: string;
    selectedOptionId: string;
    validatedOption: IncidentOption | null;
  } | null>(null);
  const activeAttempt = attemptState?.scenarioId === activeScenario.id ? attemptState : null;
  const selectedOptionId =
    activeAttempt?.selectedOptionId ?? storedForActive?.selectedOptionId ?? "";
  const validatedOption = activeAttempt
    ? activeAttempt.validatedOption
    : storedForActive?.resolved
      ? activeScenario.options.find((option) => option.id === storedForActive.selectedOptionId) ??
        activeScenario.options.find((option) => option.isRootCause) ??
        null
      : null;

  const resultRef = useRef<HTMLDivElement>(null);
  const [resultFocusVersion, setResultFocusVersion] = useState(0);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copyError, setCopyError] = useState("");
  useEffect(() => {
    if (resultFocusVersion > 0) {
      resultRef.current?.focus();
    }
  }, [resultFocusVersion]);

  function updateIncidentFilters(updates: Record<string, string | null>) {
    updateSearchParams(updates);
  }

  function handleSelectScenario(
    scenario: IncidentScenario,
    additionalParams: Record<string, string | null> = {},
  ) {
    updateIncidentFilters({ ...additionalParams, incidente: scenario.id });
    setAttemptState(null);
    setRevealedHintCount(0);
    setCopiedPrompt(false);
    setCopyError("");
    window.requestAnimationFrame(() => {
      document
        .getElementById("incident-active-title")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function handleValidateDiagnosis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOptionId) return;

    const outcome = recordIncidentDiagnosis(activeScenario.id, selectedOptionId);
    if (!outcome) return;

    setResultFocusVersion((version) => version + 1);
    setAttemptState({
      scenarioId: activeScenario.id,
      selectedOptionId,
      validatedOption: outcome.option,
    });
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
          setDailyError(
            "Não foi possível salvar a resolução diária. Verifique o armazenamento do navegador e tente novamente.",
          );
        }
      }
      triggerLessonConfetti();
    }
  }

  function handleRetry() {
    setOptionRound((value) => value + 1);
    setAttemptState({ scenarioId: activeScenario.id, selectedOptionId: "", validatedOption: null });
  }

  async function handleCopyPrompt() {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("A cópia não está disponível neste navegador.");
      }
      await navigator.clipboard.writeText(activeScenario.aiPromptTemplate);
      setCopyError("");
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch (error) {
      setCopyError(
        error instanceof Error
          ? error.message
          : "Não foi possível copiar. Selecione e copie o texto manualmente.",
      );
    }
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
  const dailyResolved = dailyHistory[today] === dailyScenario.id;
  const streak = getDailyIncidentStreak(dailyHistory, today);

  function loadDailyScenario() {
    handleSelectScenario(dailyScenario, {
      q: null,
      severidade: null,
      modulo: null,
      nivel: "TODAY",
    });
    if (!dailyResolved) {
      setAttemptState({
        scenarioId: dailyScenario.id,
        selectedOptionId: "",
        validatedOption: null,
      });
    }
  }

  function handleFilterChange(filter: IncidentDifficultyFilter) {
    if (filter === "ALL" || filter === difficultyFilter) {
      updateIncidentFilters({ nivel: null });
      return;
    }

    if (filter === "TODAY") {
      loadDailyScenario();
      return;
    }

    if (isScenarioSelected && activeScenario.level !== filter) {
      const firstMatch = INCIDENT_SCENARIOS.find((scenario) => scenario.level === filter);
      if (firstMatch) {
        handleSelectScenario(firstMatch, { nivel: filter });
        return;
      }
    }
    updateIncidentFilters({ nivel: filter });
  }

  return (
    <div className="incident-lab-page">
      <Breadcrumb
        items={[
          { label: "Início", to: paths.home },
          { label: "Simulador de Incidentes", to: paths.incidents },
        ]}
      />

      <IncidentCommandBar
        today={today}
        dailyScenario={dailyScenario}
        dailyResolved={dailyResolved}
        streak={streak}
        resolvedCount={resolvedCount}
        totalScenarios={totalScenarios}
        resolvedPercent={resolvedPercent}
        dailyError={dailyError}
        onLoadDailyScenario={loadDailyScenario}
      />

      <div
        className={`incident-master-detail${
          isScenarioSelected
            ? " incident-master-detail--detail"
            : " incident-master-detail--list"
        }`}
      >
        <IncidentQueueSidebar
          query={query}
          severityFilter={severityFilter}
          moduleFilter={moduleFilter}
          difficultyFilter={difficultyFilter}
          availableModules={availableModules}
          filteredScenarios={filteredScenarios}
          resolutions={resolutions}
          activeScenarioId={activeScenario.id}
          selectedTicketId={selectedTicketId}
          onUpdateFilters={updateIncidentFilters}
          onDifficultyChange={handleFilterChange}
          onSelectScenario={handleSelectScenario}
        />

        <Card className="incident-detail-card">
          <Button
            className="incident-back-button"
            type="button"
            variant="neutral"
            onClick={() => updateIncidentFilters({ incidente: null })}
          >
            ← Voltar para fila ({filteredScenarios.length})
          </Button>

          <article className="incident-workspace" aria-labelledby="incident-active-title">
            <IncidentTelemetryStrip
              scenario={activeScenario}
              isResolved={isResolved}
              isWrong={isWrong}
              copiedPrompt={copiedPrompt}
              copyError={copyError}
              onCopyPrompt={handleCopyPrompt}
            />

            <IncidentLogViewer
              scenario={activeScenario}
              logLines={logLines}
              revealCulprit={isResolved}
            />

            {activeScenario.payloadSnippet ? (
              <IncidentHttpInspector
                key={activeScenario.id}
                ticketNumber={activeScenario.ticketNumber}
                payload={activeScenario.payloadSnippet}
              />
            ) : null}

            <IncidentDiagnosisPanel
              scenario={activeScenario}
              placedOptions={placedOptions}
              selectedOptionId={selectedOptionId}
              validatedOption={validatedOption}
              revealedHints={revealedHintCount}
              isResolved={isResolved}
              isWrong={isWrong}
              resultRef={resultRef}
              onRevealNextHint={() =>
                setRevealedHintCount((count) =>
                  Math.min(count + 1, activeScenario.hints.length),
                )
              }
              onSelectOption={(optionId) => {
                setAttemptState({
                  scenarioId: activeScenario.id,
                  selectedOptionId: optionId,
                  validatedOption: isWrong ? null : validatedOption,
                });
              }}
              onSubmit={handleValidateDiagnosis}
              onRetry={handleRetry}
            />

            {isResolved && validatedOption ? (
              <IncidentPostMortem
                scenario={activeScenario}
                validatedOption={validatedOption}
                resultRef={resultRef}
              />
            ) : null}
          </article>
        </Card>
      </div>
    </div>
  );
}
