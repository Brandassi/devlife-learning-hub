import { CheckCircle2, Copy, Download, Inbox, RotateCcw, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import AccessibleCodeBlock from "../../components/code/AccessibleCodeBlock";
import Button from "../../components/ui/Button";
import ProgressBar from "../../components/ui/ProgressBar";
import { triggerLessonConfetti } from "../../services/celebrationService";
import { recordEngineeringActivities } from "../../services/engineeringActivityService";
import {
  API_REGISTRATION_REQUESTS,
  APPROVAL_STATUS_LABELS,
  buildGovernanceFeedbackDraft,
  clearStoredApprovalDecisions,
  evaluateApprovalDecision,
  getDailyApprovalRequests,
  loadStoredApprovalDecisions,
  removeStoredApprovalDecision,
  saveStoredApprovalDecision,
  subscribeToApprovalDecisions,
} from "../../services/apiApprovalService";
import type { ApiRegistrationRequest, ApprovalOutcome, ApprovalStatus, ApprovalVerdict, StoredApprovalDecision } from "../../services/apiApprovalService";

interface RequestState {
  status: ApprovalStatus;
  attempts: number;
  outcome: ApprovalOutcome | null;
  decidedAt: string | null;
  auditorNotes: string[];
}

const INITIAL_STATE: RequestState = { status: "PENDING", attempts: 0, outcome: null, decidedAt: null, auditorNotes: [] };
type InboxFilter = "all" | "today" | "pending" | "resolved";

function stateFromDecision(
  request: (typeof API_REGISTRATION_REQUESTS)[number],
  decision: StoredApprovalDecision,
): RequestState {
  return {
    status: decision.status,
    attempts: decision.attempts ?? 1,
    outcome: evaluateApprovalDecision(request, request.expectedVerdict),
    decidedAt: decision.decidedAt,
    auditorNotes: decision.auditorNotes,
  };
}

// Restaura o que foi decidido e salvo antes: o status persistido sobrevive ao recarregamento.
function initialStates(): Record<string, RequestState> {
  const stored = loadStoredApprovalDecisions();
  return Object.fromEntries(
    API_REGISTRATION_REQUESTS.map((request) => {
      const decision = stored[request.id];
      return [request.id, decision ? stateFromDecision(request, decision) : INITIAL_STATE];
    }),
  );
}

// Decisões que chegam do servidor (feitas em outro dispositivo) completam as que ainda estão pendentes aqui.
function withArrivedDecisions(current: Record<string, RequestState>): Record<string, RequestState> {
  const stored = loadStoredApprovalDecisions();
  const next = { ...current };

  for (const request of API_REGISTRATION_REQUESTS) {
    const decision = stored[request.id];

    if (decision && current[request.id].decidedAt !== decision.decidedAt) {
      next[request.id] = stateFromDecision(request, decision);
    }
  }

  return next;
}

function formatDecisionDate(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function GovernanceFeedback({ request, state }: { request: ApiRegistrationRequest; state: RequestState }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [exportError, setExportError] = useState(false);
  const decision: ApprovalVerdict = state.status === "APPROVED" ? "APPROVE" : "REJECT";
  const draft = buildGovernanceFeedbackDraft(request, decision, state.auditorNotes, typeof window === "undefined" ? undefined : window.location?.origin);

  async function copyDraft() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Área de transferência indisponível.");
      await navigator.clipboard.writeText(draft);
      recordEngineeringActivities([`report.${request.id}`]);
      setCopyState("copied");
    } catch (error) {
      console.error("[devlife] Falha ao copiar a devolutiva:", error);
      setCopyState("error");
    }
  }

  function exportDraft() {
    try {
      const url = URL.createObjectURL(new Blob([draft], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `devolutiva-${request.id}.txt`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      recordEngineeringActivities([`report.${request.id}`]);
      setExportError(false);
    } catch (error) {
      console.error("[devlife] Falha ao exportar a devolutiva:", error);
      setExportError(true);
    }
  }

  return (
    <section className="approval-feedback-draft" aria-label="Minuta de resposta para a squad">
      <div className="governance-actions">
        <Button type="button" variant="neutral" onClick={() => void copyDraft()}>
          <Copy size={15} aria-hidden="true" /> {copyState === "copied" ? "Copiado!" : "Copiar Minuta de Resposta para a Squad"}
        </Button>
        <Button type="button" variant="neutral" onClick={exportDraft}>
          <Download size={15} aria-hidden="true" /> Exportar minuta (.txt)
        </Button>
      </div>
      {copyState === "copied" && <span className="approval-feedback-draft__message" role="status">Minuta copiada para a área de transferência.</span>}
      {copyState === "error" && <p className="daily-incident__error" role="alert">Não foi possível copiar. Abra a devolutiva e copie o texto manualmente.</p>}
      {exportError && <p className="daily-incident__error" role="alert">Não foi possível exportar a minuta. Tente copiar o texto.</p>}
      <details className="approval-feedback-draft__details">
        <summary>Visualizar Devolutiva Formal da Governança</summary>
        <div className="approval-feedback-draft__content">
          <span className={`approval-badge approval-badge--${state.status.toLowerCase()}`}>{decision === "APPROVE" ? "Conforme" : "Ajustes necessários"}</span>
          <AccessibleCodeBlock codeText={draft} label="Devolutiva formal da governança">
            <pre tabIndex={0} aria-label="Devolutiva formal da governança">{draft}</pre>
          </AccessibleCodeBlock>
        </div>
      </details>
    </section>
  );
}

export default function ApiApprovalInbox() {
  const [selectedId, setSelectedId] = useState(API_REGISTRATION_REQUESTS[0].id);
  const [states, setStates] = useState<Record<string, RequestState>>(initialStates);
  const [storageError, setStorageError] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => subscribeToApprovalDecisions(() => setStates(withArrivedDecisions)), []);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date().toISOString().slice(0, 10)), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const request = API_REGISTRATION_REQUESTS.find((item) => item.id === selectedId) ?? API_REGISTRATION_REQUESTS[0];
  const state = states[request.id];
  const resolved = state.status !== "PENDING";
  const resolvedCount = Object.values(states).filter((item) => item.status !== "PENDING").length;
  const insecure = request.credentialType === "Nenhuma (Inseguro)";
  const dailyIds = new Set(getDailyApprovalRequests(new Date(`${today}T00:00:00Z`)).map((item) => item.id));
  const matches = (id: string, selectedFilter: InboxFilter) => selectedFilter === "all" ||
    (selectedFilter === "today" && dailyIds.has(id)) ||
    (selectedFilter === "pending" && states[id].status === "PENDING") ||
    (selectedFilter === "resolved" && states[id].status !== "PENDING");
  const filteredRequests = API_REGISTRATION_REQUESTS.filter((item) => matches(item.id, filter));
  const filters: { id: InboxFilter; label: string; count: number }[] = [
    { id: "all", label: "Todas", count: API_REGISTRATION_REQUESTS.length },
    { id: "today", label: "Demandas Prioritárias de Hoje", count: dailyIds.size },
    { id: "pending", label: "Pendentes", count: API_REGISTRATION_REQUESTS.length - resolvedCount },
    { id: "resolved", label: "Resolvidas", count: resolvedCount },
  ];

  function changeFilter(next: InboxFilter) {
    setFilter(next);
    const first = API_REGISTRATION_REQUESTS.find((item) => matches(item.id, next));
    if (first) setSelectedId(first.id);
  }

  function decide(decision: ApprovalVerdict) {
    const outcome = evaluateApprovalDecision(request, decision);
    const attempts = state.attempts + 1;
    const decidedAt = outcome.correct ? new Date().toISOString() : null;

    if (outcome.correct && decidedAt && outcome.status !== "PENDING") {
      try {
        saveStoredApprovalDecision({
          requestId: request.id,
          status: outcome.status,
          decidedAt,
          auditorNotes: outcome.details.length > 0 ? outcome.details : [outcome.message],
          attempts,
        });
        setStorageError("");
      } catch (error) {
        console.error("[devlife] Falha ao salvar a decisão da Fila de Homologação:", error);
        setStorageError("A decisão está correta, mas não foi possível salvá-la neste navegador; ela não será mantida ao recarregar.");
      }
    }

    setStates((current) => ({ ...current, [request.id]: { status: outcome.status, attempts, outcome, decidedAt, auditorNotes: outcome.details.length > 0 ? outcome.details : [outcome.message] } }));
    if (outcome.correct) {
      triggerLessonConfetti();
    }
  }

  function reevaluate() {
    try {
      removeStoredApprovalDecision(request.id);
      setStorageError("");
    } catch (error) {
      console.error("[devlife] Falha ao remover a decisão salva:", error);
      setStorageError("Não foi possível atualizar o histórico salvo neste navegador.");
    }
    setStates((current) => ({ ...current, [request.id]: INITIAL_STATE }));
  }

  function clearHistory() {
    try {
      clearStoredApprovalDecisions();
      setStorageError("");
    } catch (error) {
      console.error("[devlife] Falha ao limpar o histórico da Fila de Homologação:", error);
      setStorageError("Não foi possível limpar o histórico salvo neste navegador.");
    }
    setStates(initialStates());
  }

  return (
    <section className="api-guide" aria-labelledby="approval-inbox-title">
      <div className="api-guide__intro">
        <h2 id="approval-inbox-title"><Inbox size={20} aria-hidden="true" /> Fila de Homologação (Inbox de Solicitações)</h2>
        <p>
          Você é o auditor de governança. Abra cada solicitação das squads, confira os dados e decida entre aprovar ou
          solicitar ajustes. Os dados são fictícios e as regras são didáticas; confirme as políticas vigentes.
        </p>
        <p><strong>{resolvedCount} de {API_REGISTRATION_REQUESTS.length} solicitações resolvidas</strong></p>
        <ProgressBar value={Math.round(resolvedCount / API_REGISTRATION_REQUESTS.length * 100)} label="Solicitações resolvidas" />
        <p className="approval-inbox__history">
          As decisões corretas ficam salvas neste navegador.{" "}
          <button type="button" className="incident-filter__clear" onClick={clearHistory}>Limpar Histórico de Avaliações</button>
        </p>
        {storageError && <p className="daily-incident__error" role="alert">{storageError}</p>}
      </div>

      <div className="approval-inbox">
        <aside className="approval-inbox__sidebar">
          <div className="approval-inbox__filters" role="group" aria-label="Filtrar solicitações">
            {filters.map((item) => (
              <button key={item.id} type="button" className={`incident-filter__button${filter === item.id ? " incident-filter__button--active" : ""}`}
                aria-pressed={filter === item.id} onClick={() => changeFilter(item.id)}>{item.label} ({item.count})</button>
            ))}
          </div>
        <nav className="approval-inbox__list" aria-label="Solicitações da fila">
          {filteredRequests.length === 0 && <p>Nenhuma solicitação neste filtro.</p>}
          {filteredRequests.map((item) => {
            const itemStatus = states[item.id].status;
            return (
              <button key={item.id} type="button" className={`approval-inbox__item${item.id === request.id ? " approval-inbox__item--active" : ""}`}
                aria-pressed={item.id === request.id} onClick={() => setSelectedId(item.id)}>
                <span className="approval-inbox__item-id">{item.id}</span>
                <strong>{item.squadName}</strong>
                <code>{item.draft.name}</code>
                <span className={`approval-badge approval-badge--${itemStatus.toLowerCase()}`}>{APPROVAL_STATUS_LABELS[itemStatus]}</span>
              </button>
            );
          })}
        </nav>
        </aside>

        {(filteredRequests.length > 0 || state.outcome) && <article className="approval-request" aria-labelledby="approval-request-title">
          <header>
            <h3 id="approval-request-title">{request.id} · {request.squadName}</h3>
            <span className={`approval-badge approval-badge--${state.status.toLowerCase()}`}>{APPROVAL_STATUS_LABELS[state.status]}</span>
          </header>
          <p className="approval-request__meta">Solicitante: {request.requester} · Enviada: {request.submissionDate}</p>
          {state.decidedAt && (
            <p className="approval-request__meta">Última avaliação: <time dateTime={state.decidedAt}>{formatDecisionDate(state.decidedAt)}</time></p>
          )}

          <div className="approval-request__grid">
            <section>
              <h4>Metadados do Gateway</h4>
              <dl>
                <dt>Nome</dt><dd><code>{request.draft.name}</code></dd>
                <dt>Descrição</dt><dd>{request.draft.description}</dd>
                <dt>Escopo</dt><dd>{request.draft.scope}</dd>
                <dt>Fluxo</dt><dd>{request.draft.flow}</dd>
                <dt>Responsáveis</dt><dd>{request.draft.group} · {request.draft.squad}</dd>
                <dt>Visibilidade</dt><dd>{request.draft.visibility}</dd>
              </dl>
            </section>
            <section>
              <h4>Upstream</h4>
              <dl>
                <dt>URL</dt><dd><code>{request.upstreamConfig.url}</code></dd>
                <dt>Timeout</dt><dd>{request.upstreamConfig.timeoutMs.toLocaleString("pt-BR")} ms</dd>
                <dt>Tentativas de retry</dt><dd>{request.upstreamConfig.retryAttempts}</dd>
                <dt>Healthcheck</dt><dd>{request.draft.healthcheckPath}</dd>
              </dl>
              <h4>Consumidores e tráfego</h4>
              <dl><dt>Aplicações</dt><dd>{request.draft.consumerApps.join(", ") || "Nenhuma"}</dd><dt>Cota</dt><dd>{request.draft.rateLimitRpm} RPM</dd></dl>
              <h4>Credencial</h4>
              <p><span className={`approval-credential${insecure ? " approval-credential--insecure" : ""}`}>{request.credentialType}</span></p>
              <dl><dt>Escopos</dt><dd>{request.draft.scopes.join(", ") || "Nenhum"}</dd></dl>
            </section>
          </div>

          <div className="governance-actions">
            <Button type="button" variant="success" onClick={() => decide("APPROVE")} disabled={resolved}>
              <CheckCircle2 size={15} aria-hidden="true" /> Aprovar Solicitação
            </Button>
            <Button type="button" variant="neutral" onClick={() => decide("REJECT")} disabled={resolved}>
              <ShieldAlert size={15} aria-hidden="true" /> Solicitar Ajustes (Reprovar)
            </Button>
            {resolved && (
              <Button type="button" variant="neutral" size="sm" onClick={reevaluate}>
                <RotateCcw size={14} aria-hidden="true" /> Reavaliar solicitação
              </Button>
            )}
          </div>

          {state.outcome && (
            <div className={`governance-feedback${state.outcome.correct ? " governance-feedback--correct" : ""}`} role="status">
              <strong>{state.outcome.title}</strong>
              <p>{state.outcome.message}</p>
              {state.outcome.details.length > 0 && (
                <ul>{state.outcome.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
              )}
              {state.attempts > 1 && <p>Tentativas nesta solicitação: {state.attempts}</p>}
            </div>
          )}
          {resolved && state.outcome?.correct && <GovernanceFeedback key={`${request.id}-${state.decidedAt}`} request={request} state={state} />}
        </article>}
      </div>
    </section>
  );
}
