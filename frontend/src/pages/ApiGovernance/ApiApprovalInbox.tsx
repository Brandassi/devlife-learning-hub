import { CheckCircle2, Inbox, RotateCcw, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import Button from "../../components/ui/Button";
import { triggerLessonConfetti } from "../../services/celebrationService";
import {
  API_REGISTRATION_REQUESTS,
  APPROVAL_STATUS_LABELS,
  clearStoredApprovalDecisions,
  evaluateApprovalDecision,
  loadStoredApprovalDecisions,
  removeStoredApprovalDecision,
  saveStoredApprovalDecision,
  subscribeToApprovalDecisions,
} from "../../services/apiApprovalService";
import type { ApprovalOutcome, ApprovalStatus, ApprovalVerdict, StoredApprovalDecision } from "../../services/apiApprovalService";

interface RequestState {
  status: ApprovalStatus;
  attempts: number;
  outcome: ApprovalOutcome | null;
  decidedAt: string | null;
}

const INITIAL_STATE: RequestState = { status: "PENDING", attempts: 0, outcome: null, decidedAt: null };

function stateFromDecision(
  request: (typeof API_REGISTRATION_REQUESTS)[number],
  decision: StoredApprovalDecision,
): RequestState {
  return {
    status: decision.status,
    attempts: decision.attempts ?? 1,
    outcome: evaluateApprovalDecision(request, request.expectedVerdict),
    decidedAt: decision.decidedAt,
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

export default function ApiApprovalInbox() {
  const [selectedId, setSelectedId] = useState(API_REGISTRATION_REQUESTS[0].id);
  const [states, setStates] = useState<Record<string, RequestState>>(initialStates);
  const [storageError, setStorageError] = useState("");

  useEffect(() => subscribeToApprovalDecisions(() => setStates(withArrivedDecisions)), []);
  const request = API_REGISTRATION_REQUESTS.find((item) => item.id === selectedId) ?? API_REGISTRATION_REQUESTS[0];
  const state = states[request.id];
  const resolved = state.status !== "PENDING";
  const resolvedCount = Object.values(states).filter((item) => item.status !== "PENDING").length;
  const insecure = request.credentialType === "Nenhuma (Inseguro)";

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

    setStates((current) => ({ ...current, [request.id]: { status: outcome.status, attempts, outcome, decidedAt } }));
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
        <p className="approval-inbox__history">
          As decisões corretas ficam salvas neste navegador.{" "}
          <button type="button" className="incident-filter__clear" onClick={clearHistory}>Limpar Histórico de Avaliações</button>
        </p>
        {storageError && <p className="daily-incident__error" role="alert">{storageError}</p>}
      </div>

      <div className="approval-inbox">
        <nav className="approval-inbox__list" aria-label="Solicitações pendentes">
          {API_REGISTRATION_REQUESTS.map((item) => {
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

        <article className="approval-request" aria-labelledby="approval-request-title">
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
              </dl>
              <h4>Credencial</h4>
              <p><span className={`approval-credential${insecure ? " approval-credential--insecure" : ""}`}>{request.credentialType}</span></p>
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
        </article>
      </div>
    </section>
  );
}
