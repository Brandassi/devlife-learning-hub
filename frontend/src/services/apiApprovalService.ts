import { evaluateGatewayDraft } from "./internalGovernanceGuide";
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

export type CredentialType = "OAuth2 Bearer" | "mTLS" | "Nenhuma (Inseguro)";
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
export const MAX_RETRY_ATTEMPTS = 3;

export const API_REGISTRATION_REQUESTS: readonly ApiRegistrationRequest[] = [
  {
    id: "REQ-CB-301",
    squadName: "Squad Marketplace",
    requester: "dev.backend@casasbahia.com.br",
    submissionDate: "Há 2 horas",
    draft: {
      name: "mktplace_sellers",
      description: "Cadastro e consulta de vendedores do marketplace.",
      scope: "Interno",
      flow: "Proxy",
      group: "Vendas",
      squad: "squad-marketplace",
      visibility: "Catálogo interno",
    },
    upstreamConfig: { url: "http://ms-marketplace-sellers.marketplace.svc.cluster.local:8080", timeoutMs: 3000, retryAttempts: 2 },
    credentialType: "OAuth2 Bearer",
    expectedVerdict: "REJECT",
    violationNotes: [
      "O nome mktplace_sellers usa snake_case; o padrão é kebab-case.",
      "O nome não tem prefixo de domínio (cb-, core-, logistica- ou vendas-).",
      "A descrição não cita a Squad ou a Tribo mantenedora.",
    ],
    reviewGuidance:
      "O desenho técnico está correto (upstream, timeout e credencial), mas nome e descrição dificultam encontrar e sustentar a API. Solicite ajustes para algo como vendas-marketplace-vendedores e cite a Squad mantenedora.",
  },
  {
    id: "REQ-CB-302",
    squadName: "Squad Checkout",
    requester: "checkout.dev@casasbahia.com.br",
    submissionDate: "Há 5 horas",
    draft: {
      name: "cb-checkout-autorizacao",
      description: "Autorização de pagamentos do Checkout, mantida pela Squad Checkout.",
      scope: "Interno",
      flow: "Proxy",
      group: "Pagamentos",
      squad: "squad-checkout",
      visibility: "Catálogo interno",
    },
    upstreamConfig: { url: "http://ms-checkout-autorizacao.checkout.svc.cluster.local:8080", timeoutMs: 3000, retryAttempts: 2 },
    credentialType: "OAuth2 Bearer",
    expectedVerdict: "APPROVE",
    violationNotes: [],
    reviewGuidance:
      "A solicitação cumpre as regras: nome em kebab-case com prefixo de domínio, descrição com a Squad mantenedora, escopo interno, timeout de 3000 ms, retry limitado e autenticação OAuth2 Bearer. Pode ser aprovada.",
  },
  {
    id: "REQ-CB-303",
    squadName: "Squad Frete",
    requester: "frete.parceiros@casasbahia.com.br",
    submissionDate: "Ontem",
    draft: {
      name: "logistica-frete-cotacoes",
      description: "Cotação de frete para parceiros, mantida pela Squad Frete.",
      scope: "Externo",
      flow: "Proxy",
      group: "Logística",
      squad: "squad-frete",
      visibility: "Pública",
    },
    upstreamConfig: { url: "http://ms-frete-cotacoes.frete.svc.cluster.local:8080", timeoutMs: 30000, retryAttempts: 2 },
    credentialType: "Nenhuma (Inseguro)",
    expectedVerdict: "REJECT",
    violationNotes: [
      "Escopo Externo e visibilidade Pública sem nenhuma autenticação expõem a API a qualquer pessoa.",
      "O timeout de 30.000 ms mantém threads presas se o upstream ficar lento e pode derrubar o serviço em cascata.",
    ],
    reviewGuidance:
      "Uma API exposta fora da empresa precisa de autenticação forte, limites de uso e revisão de segurança. Peça credencial (OAuth2 ou mTLS) e um timeout curto, como 3000 ms, antes de reavaliar.",
  },
  {
    id: "REQ-CB-304",
    squadName: "Squad Cartões",
    requester: "cartoes.api@casasbahia.com.br",
    submissionDate: "Há 3 dias",
    draft: {
      name: "core-cartoes-pagamentos",
      description: "Consulta de dados de cartão e pagamento, mantida pela Squad Cartões.",
      scope: "Interno",
      flow: "Proxy",
      group: "Pagamentos",
      squad: "squad-cartoes",
      visibility: "Restrita aos responsáveis",
    },
    upstreamConfig: { url: "http://ms-cartoes-pagamentos.cartoes.svc.cluster.local:8443", timeoutMs: 3000, retryAttempts: 1 },
    credentialType: "Nenhuma (Inseguro)",
    expectedVerdict: "REJECT",
    violationNotes: [
      "O endpoint expõe dados sensíveis de pagamento sem exigir nenhuma credencial.",
      "Ser interno não dispensa autenticação: qualquer sistema da rede poderia ler esses dados.",
    ],
    reviewGuidance:
      "Dados de cartão e pagamento exigem autenticação forte e controle de acesso, como mTLS ou OAuth2 com escopos mínimos. O restante do cadastro está adequado; reprove até que a credencial seja definida.",
  },
];

// Regras objetivas aplicadas ao pedido: usadas para conferir se o veredito esperado é coerente.
export function findRequestViolations(request: ApiRegistrationRequest): string[] {
  const { draft, upstreamConfig, credentialType } = request;
  const evaluation = evaluateGatewayDraft(draft);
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
  }
  if (upstreamConfig.timeoutMs <= 0 || upstreamConfig.timeoutMs > MAX_UPSTREAM_TIMEOUT_MS) {
    violations.push(`upstream: o timeout deve estar entre 1 e ${MAX_UPSTREAM_TIMEOUT_MS} ms.`);
  }
  if (upstreamConfig.retryAttempts < 0 || upstreamConfig.retryAttempts > MAX_RETRY_ATTEMPTS) {
    violations.push(`upstream: use no máximo ${MAX_RETRY_ATTEMPTS} tentativas de retry.`);
  }

  return violations;
}

export function expectedVerdictFor(request: ApiRegistrationRequest): ApprovalVerdict {
  return findRequestViolations(request).length === 0 ? "APPROVE" : "REJECT";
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
