import approvalRequests from "../data/apiApprovalRequests.json";
import { paths } from "../routes";
import { evaluateGatewayInfo, UPSTREAM_URL_PATTERN, validateGatewayApp, validateGatewayCredential } from "./internalGovernanceGuide";
import type { GatewayDraft } from "./internalGovernanceGuide";
import {
  dropClearedRecords,
  getPendingRemovals,
  isGovernanceSyncEnabled,
  newerOf,
  pullGovernanceRecords,
  pushGovernanceRecords,
  queueRemovals,
  scheduleGovernanceSync,
  settleRemovals,
} from "./governanceSync";

// Solicitações fictícias de cadastro de API para treinar a decisão de um auditor de governança.
// Nomes, e-mails e valores são exemplos didáticos e devem ser confrontados com as políticas vigentes.

export type CredentialType = "OAuth2 Bearer" | "mTLS" | "API Key" | "Nenhuma (Inseguro)";
export type ApprovalVerdict = "APPROVE" | "REJECT";

export interface UpstreamConfig {
  url: string;
  timeoutMs: number;
  retryAttempts: number;
}

export interface ApiRegistrationRequest {
  id: string;
  squadName: string;
  requester: string;
  submissionDate: string;
  draft: GatewayDraft;
  upstreamConfig: UpstreamConfig;
  credentialType: CredentialType;
  expectedVerdict: ApprovalVerdict;
  violationNotes: string[];
  reviewGuidance: string;
}

export const MAX_UPSTREAM_TIMEOUT_MS = 5000;
export const MAX_RETRY_ATTEMPTS = 2;

export const API_REGISTRATION_REQUESTS: readonly ApiRegistrationRequest[] = approvalRequests.map((item): ApiRegistrationRequest => {
  const draft = item.draft;
  if (draft.credentialType !== "" && draft.credentialType !== "OAuth2 Bearer" && draft.credentialType !== "mTLS" && draft.credentialType !== "API Key") {
    throw new Error(`Credencial inválida na solicitação ${item.id}`);
  }
  if (item.expectedVerdict !== "APPROVE" && item.expectedVerdict !== "REJECT") throw new Error(`Veredito inválido na solicitação ${item.id}`);
  return {
    ...item, draft: { ...draft, credentialType: draft.credentialType },
    upstreamConfig: { url: draft.upstreamUrl, timeoutMs: draft.timeoutMs, retryAttempts: draft.retryAttempts },
    credentialType: draft.credentialType || "Nenhuma (Inseguro)", expectedVerdict: item.expectedVerdict,
  };
});

// A seleção é estável para qualquer dispositivo na mesma data UTC.
export function getDailyApprovalRequests(date = new Date()): readonly ApiRegistrationRequest[] {
  const day = date.toISOString().slice(0, 10);
  let seed = 2166136261;
  for (const character of day) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
  const count = 1 + seed % 3;
  const shuffled = [...API_REGISTRATION_REQUESTS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

// Regras objetivas aplicadas ao pedido: usadas para conferir se o veredito esperado é coerente.
export function findRequestViolations(request: ApiRegistrationRequest): string[] {
  const { draft, upstreamConfig, credentialType } = request;
  const evaluation = evaluateGatewayInfo(draft);
  const violations: string[] = [];

  for (const [field, result] of Object.entries(evaluation.fields)) {
    if (result.status !== "ok" && field !== "scope" && field !== "visibility") {
      violations.push(...result.messages.map((message) => `${field}: ${message}`));
    }
  }

  if (draft.visibility === "Pública") {
    violations.push("visibility: visibilidade Pública exige aprovação de segurança.");
  }
  if (draft.scope === "" || draft.visibility === "") {
    violations.push("scope/visibility: escopo e visibilidade são obrigatórios.");
  } else if (draft.scope === "Interno" && draft.visibility === "Pública") {
    violations.push("scope: escopo Interno é incompatível com visibilidade Pública.");
  }
  if (credentialType === "Nenhuma (Inseguro)") {
    violations.push("credential: toda API exige autenticação do consumidor.");
  } else {
    const credential = validateGatewayCredential(draft.credentialType, draft.scopes);
    if (credential.status !== "ok") violations.push(...credential.messages.map((message) => `credential: ${message}`));
  }
  const app = validateGatewayApp(draft.consumerApps, draft.rateLimitRpm);
  if (app.status === "error" || app.status === "empty") violations.push(...app.messages.map((message) => `app: ${message}`));
  if (!UPSTREAM_URL_PATTERN.test(upstreamConfig.url)) {
    violations.push("upstream: use uma URL interna .svc.cluster.local válida.");
  }
  if (upstreamConfig.timeoutMs <= 0 || upstreamConfig.timeoutMs > MAX_UPSTREAM_TIMEOUT_MS) {
    violations.push(`upstream: o timeout deve estar entre 1 e ${MAX_UPSTREAM_TIMEOUT_MS} ms.`);
  }
  if (!Number.isInteger(upstreamConfig.retryAttempts) || upstreamConfig.retryAttempts < 0 || upstreamConfig.retryAttempts > MAX_RETRY_ATTEMPTS) {
    violations.push(`upstream: use no máximo ${MAX_RETRY_ATTEMPTS} tentativas de retry.`);
  }

  return violations;
}

export function expectedVerdictFor(request: ApiRegistrationRequest): ApprovalVerdict {
  return findRequestViolations(request).length === 0 ? "APPROVE" : "REJECT";
}

export const GATEWAY_PLAYBOOK_PATH = `${paths.playbook}#gateway-governanca`;

export function buildGovernanceFeedbackDraft(
  request: ApiRegistrationRequest,
  decision: ApprovalVerdict,
  notes: string[],
  baseUrl?: string,
): string {
  const summary = [
    `Chamado: ${request.id}`,
    `Squad: ${request.squadName}`,
    `Data de envio: ${request.submissionDate}`,
  ];
  const playbook = baseUrl ? new URL(GATEWAY_PLAYBOOK_PATH, baseUrl).href : GATEWAY_PLAYBOOK_PATH;

  if (decision === "APPROVE") {
    return [
      "API Homologada para o Gateway",
      "",
      ...summary,
      "",
      `API: ${request.draft.name}`,
      `Upstream interno: ${request.upstreamConfig.url}`,
      `Cota liberada: ${request.draft.rateLimitRpm} RPM`,
      `Credencial aprovada: ${request.credentialType}`,
      "",
      "A configuração foi homologada neste exercício. Prossiga com a publicação conforme o processo e as políticas vigentes.",
      `Playbook Técnico — Governança de APIs e Gateway: ${playbook}`,
    ].join("\n");
  }

  const violations = findRequestViolations(request);
  const steps: string[] = [];
  const has = (prefix: string) => violations.some((item) => item.startsWith(prefix));
  if (has("name:") || has("description:") || has("owners:") || has("flow:")) {
    steps.push("Revise o nome em kebab-case com prefixo de domínio, a descrição, os responsáveis e o fluxo no cadastro e na especificação.");
  }
  if (has("scope") || has("visibility:")) {
    steps.push("Ajuste o escopo e a visibilidade ao público previsto; solicite revisão de segurança para exposição pública.");
  }
  if (has("upstream:")) {
    steps.push(`Corrija a URL interna, o timeout (${request.upstreamConfig.timeoutMs} ms; máximo ${MAX_UPSTREAM_TIMEOUT_MS} ms) e os retries (máximo ${MAX_RETRY_ATTEMPTS}), conforme os apontamentos.`);
  }
  if (has("app:")) {
    steps.push("Cadastre ao menos uma aplicação consumidora e uma cota de tráfego positiva no Gateway.");
  }
  if (has("credential:")) {
    steps.push("Configure autenticação segura com OAuth2 Bearer ou mTLS e escopos mínimos no formato acao:recurso; atualize também a spec.");
  }
  const suppliedNotes = notes.map((note) => note.trim()).filter(Boolean);
  const findings = [...new Set([...suppliedNotes, ...violations])];
  steps.push(request.reviewGuidance);
  steps.push("Teste o contrato e os controles ajustados, atualize a documentação e submeta a solicitação novamente para homologação.");

  return [
    "Devolutiva de Homologação — Ajustes Solicitados",
    "",
    "1. Resumo do chamado",
    ...summary,
    `API: ${request.draft.name}`,
    "",
    "2. Apontamentos críticos",
    ...(findings.length ? findings.map((item) => `- ${item}`) : ["- Revise os pontos registrados na avaliação antes de reenviar."]),
    "",
    "3. Passo a passo para correção",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "4. Referência técnica",
    `Playbook Técnico — Governança de APIs e Gateway: ${playbook}`,
    "",
    "Minuta didática: confirme as políticas vigentes antes de aplicar em produção.",
  ].join("\n");
}

export type ApprovalStatus = "PENDING" | "APPROVED" | "CHANGES_REQUESTED";

export interface ApprovalOutcome {
  correct: boolean;
  status: ApprovalStatus;
  title: string;
  message: string;
  details: string[];
}

export function evaluateApprovalDecision(
  request: ApiRegistrationRequest,
  decision: ApprovalVerdict,
): ApprovalOutcome {
  if (decision === request.expectedVerdict) {
    return {
      correct: true,
      status: decision === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED",
      title: decision === "APPROVE" ? "Aprovação correta!" : "Reprovação correta!",
      message: request.reviewGuidance,
      details: request.violationNotes,
    };
  }

  if (decision === "APPROVE") {
    return {
      correct: false,
      status: "PENDING",
      title: "Atenção: esta aprovação deixaria passar um risco para produção.",
      message: "A solicitação tem infrações de governança que passariam despercebidas:",
      details: request.violationNotes,
    };
  }

  return {
    correct: false,
    status: "PENDING",
    title: "Esta solicitação estava conforme.",
    message: `Reprovar sem uma infração real atrasa a squad e enfraquece a confiança no processo. ${request.reviewGuidance}`,
    details: [],
  };
}

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovado",
  CHANGES_REQUESTED: "Ajustes Solicitados",
};

// Persistência das decisões corretas da Fila de Homologação ---------------------------------------------------
//
// O localStorage é o cache imediato (offline first); cada ação também é enviada, em segundo plano, à ponte Java
// (MySQL), para a liderança ver as métricas de qualquer dispositivo. Ver governanceSync.ts.

export const GOVERNANCE_INBOX_STORAGE_KEY = "devlife.governance_inbox.v1";

export interface StoredApprovalDecision {
  requestId: string;
  status: "APPROVED" | "CHANGES_REQUESTED";
  decidedAt: string; // ISO Date
  auditorNotes: string[];
  // Decisões tomadas até acertar (inclui a correta); alimenta o nível de assertividade.
  attempts?: number;
}

function storage(): Storage | null {
  return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
}

// Só valem decisões corretas e datadas: dados alterados ou de um catálogo antigo são ignorados.
function normalizeDecisions(parsed: unknown): Record<string, StoredApprovalDecision> {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }

  const decisions: Record<string, StoredApprovalDecision> = {};

  for (const request of API_REGISTRATION_REQUESTS) {
    const entry = (parsed as Record<string, Partial<StoredApprovalDecision> | null>)[request.id];
    const expectedStatus = request.expectedVerdict === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED";

    if (entry && entry.status === expectedStatus && typeof entry.decidedAt === "string" && !Number.isNaN(Date.parse(entry.decidedAt))) {
      decisions[request.id] = {
        requestId: request.id,
        status: expectedStatus,
        decidedAt: entry.decidedAt,
        auditorNotes: Array.isArray(entry.auditorNotes) ? entry.auditorNotes.filter((note): note is string => typeof note === "string") : [],
        attempts: typeof entry.attempts === "number" && entry.attempts >= 1 ? Math.floor(entry.attempts) : 1,
      };
    }
  }

  return decisions;
}

// A lista que a ponte devolve, no mesmo formato do cache local.
function decisionsFromList(list: readonly unknown[]): Record<string, StoredApprovalDecision> {
  const byId: Record<string, unknown> = {};

  for (const item of list) {
    const id = (item as { requestId?: unknown } | null)?.requestId;

    if (typeof id === "string") {
      byId[id] = item;
    }
  }

  return normalizeDecisions(byId);
}

export function loadStoredApprovalDecisions(): Record<string, StoredApprovalDecision> {
  const store = storage();
  if (!store) {
    return {};
  }
  try {
    const raw = store.getItem(GOVERNANCE_INBOX_STORAGE_KEY);
    return normalizeDecisions(raw ? JSON.parse(raw) : {});
  } catch (error) {
    console.error("[devlife] Não foi possível ler o histórico da Fila de Homologação:", error);
    return {};
  }
}

function writeStoredDecisions(decisions: Record<string, StoredApprovalDecision>): void {
  const store = storage();
  if (!store) {
    throw new Error("O armazenamento do navegador não está disponível.");
  }
  store.setItem(GOVERNANCE_INBOX_STORAGE_KEY, JSON.stringify(decisions));
}

const listeners = new Set<() => void>();

// A tela se atualiza quando uma decisão chega de outro dispositivo (ou o histórico é limpo).
export function subscribeToApprovalDecisions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyApprovalListeners(): void {
  listeners.forEach((listener) => listener());
}

function queueRemoval(ids: readonly string[]): void {
  if (isGovernanceSyncEnabled()) {
    queueRemovals("inbox", ids);
  }
}

export function saveStoredApprovalDecision(decision: StoredApprovalDecision): void {
  if (!API_REGISTRATION_REQUESTS.some((request) => request.id === decision.requestId)) {
    throw new Error(`Solicitação desconhecida: ${decision.requestId}`);
  }
  writeStoredDecisions({ ...loadStoredApprovalDecisions(), [decision.requestId]: decision });
  void syncApprovalDecisions();
}

export function removeStoredApprovalDecision(requestId: string): void {
  const decisions = loadStoredApprovalDecisions();
  delete decisions[requestId];
  writeStoredDecisions(decisions);
  queueRemoval([requestId]);
  void syncApprovalDecisions();
}

export function clearStoredApprovalDecisions(): void {
  storage()?.removeItem(GOVERNANCE_INBOX_STORAGE_KEY);
  queueRemoval(API_REGISTRATION_REQUESTS.map((request) => request.id));
  void syncApprovalDecisions();
}

export function summarizeApprovalDecisions(
  decisions: readonly Pick<StoredApprovalDecision, "attempts">[],
): { resolvedCount: number; totalCount: number; accuracyPercent: number } {
  const attempts = decisions.reduce((sum, decision) => sum + (decision.attempts ?? 1), 0);
  return {
    resolvedCount: decisions.length,
    totalCount: API_REGISTRATION_REQUESTS.length,
    accuracyPercent: attempts === 0 ? 0 : Math.round((decisions.length / attempts) * 100),
  };
}

export function getGovernanceInboxSummary(): { resolvedCount: number; totalCount: number; accuracyPercent: number } {
  return summarizeApprovalDecisions(Object.values(loadStoredApprovalDecisions()));
}

// Sincronização com a ponte Java ------------------------------------------------------------------------------

// Envia o que este dispositivo tem (e o que foi limpo, e quando) e traz o que a ponte tem: serve tanto para cada ação
// quanto para a carga inicial. Uma decisão mais nova vence a outra cópia de si mesma, e o que a ponte diz que foi
// limpo some também daqui, em vez de ser reenviado como novo.
export function syncApprovalDecisions(): Promise<void> {
  return scheduleGovernanceSync("inbox", async () => {
    const removed = getPendingRemovals("inbox");
    const local = loadStoredApprovalDecisions();
    const reply = await pushGovernanceRecords("inbox", Object.values(local), removed);
    const remote = decisionsFromList(reply.records);

    settleRemovals("inbox", removed.map((entry) => entry.id));

    const joined = { ...local };
    for (const decision of Object.values(remote)) {
      joined[decision.requestId] = newerOf(local[decision.requestId], decision, (item) => item.decidedAt);
    }

    const merged = dropClearedRecords(joined, reply.removed, (item) => item.decidedAt).records;

    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      writeStoredDecisions(merged);
      notifyApprovalListeners();
    }
  });
}

// As decisões de uma pessoa, como a ponte as guarda: é o que a liderança lê para o colaborador selecionado.
export async function fetchApprovalDecisionsFor(userId: string): Promise<StoredApprovalDecision[]> {
  return Object.values(decisionsFromList((await pullGovernanceRecords("inbox", userId)).records));
}
