export type GovernanceRuleId = "rest" | "versioning" | "correlation" | "problemDetails";

export interface GovernanceRule {
  id: GovernanceRuleId;
  label: string;
  question: string;
}

export interface ApiGovernanceContract {
  id: string;
  title: string;
  description: string;
  yaml: string;
  rules: Record<GovernanceRuleId, { compliant: boolean; explanation: string }>;
}

export const GOVERNANCE_RULES: readonly GovernanceRule[] = [
  { id: "rest", label: "REST", question: "O caminho representa um recurso e usa um método HTTP adequado?" },
  { id: "versioning", label: "Versionamento", question: "O caminho da API identifica sua versão?" },
  { id: "correlation", label: "Rastreabilidade", question: "A operação documenta o header X-Correlation-Id?" },
  { id: "problemDetails", label: "Erros", question: "A resposta de erro 400 usa application/problem+json com campos de problema?" },
];

function contractYaml(title: string, path: string, correlation: boolean, problem: boolean): string {
  return `openapi: 3.0.3
info:
  title: API de ${title}
  version: 1.0.0
paths:
  ${path}:
    get:
      summary: Consultar ${title.toLowerCase()}
      parameters:
        - in: query
          name: filtro
          required: false
          schema:
            type: string
${correlation ? `        - in: header
          name: X-Correlation-Id
          required: true
          schema:
            type: string
` : ""}      responses:
        '200':
          description: Consulta realizada
          content:
            application/json:
              schema:
                type: object
                properties:
                  resultado:
                    type: string
        '400':
          description: Parâmetros inválidos
          content:
            ${problem ? "application/problem+json" : "application/json"}:
              schema:
                type: object
                properties:
                  ${problem ? `type:
                    type: string
                  title:
                    type: string
                  status:
                    type: integer
                  detail:
                    type: string` : `mensagem:
                    type: string`}
`;
}

export const API_GOVERNANCE_CONTRACTS: readonly ApiGovernanceContract[] = [
  {
    id: "checkout", title: "Checkout", description: "Consulta de pedidos para o aplicativo.",
    yaml: contractYaml("Checkout", "/v1/pedidos", true, true),
    rules: {
      rest: { compliant: true, explanation: "GET consulta o recurso pedidos." },
      versioning: { compliant: true, explanation: "O caminho começa por /v1/." },
      correlation: { compliant: true, explanation: "X-Correlation-Id está documentado como header." },
      problemDetails: { compliant: true, explanation: "O erro 400 usa application/problem+json e campos de Problem Details." },
    },
  },
  {
    id: "catalogo", title: "Catálogo", description: "Busca de produtos do catálogo omnichannel.",
    yaml: contractYaml("Catálogo", "/buscarProdutos", true, true),
    rules: {
      rest: { compliant: false, explanation: "O caminho usa o verbo buscar; prefira GET /v1/produtos." },
      versioning: { compliant: false, explanation: "Falta uma versão no caminho, por exemplo /v1/." },
      correlation: { compliant: true, explanation: "O header X-Correlation-Id está documentado." },
      problemDetails: { compliant: true, explanation: "O erro 400 usa application/problem+json com campos de problema." },
    },
  },
  {
    id: "frete", title: "Frete", description: "Consulta de opções de entrega ao carrinho.",
    yaml: contractYaml("Frete", "/v1/cotacoes-frete", false, true),
    rules: {
      rest: { compliant: true, explanation: "GET consulta o recurso de cotações." },
      versioning: { compliant: true, explanation: "O caminho começa por /v1/." },
      correlation: { compliant: false, explanation: "A operação não documenta o header X-Correlation-Id." },
      problemDetails: { compliant: true, explanation: "O erro 400 usa application/problem+json com campos de problema." },
    },
  },
  {
    id: "lojas", title: "Lojas", description: "Consulta de lojas disponíveis para retirada.",
    yaml: contractYaml("Lojas", "/v1/lojas", true, false),
    rules: {
      rest: { compliant: true, explanation: "GET consulta o recurso lojas." },
      versioning: { compliant: true, explanation: "O caminho começa por /v1/." },
      correlation: { compliant: true, explanation: "O header X-Correlation-Id está documentado." },
      problemDetails: { compliant: false, explanation: "O erro 400 usa application/json com apenas mensagem, não Problem Details." },
    },
  },
];

export type GovernanceAnswers = Partial<Record<GovernanceRuleId, boolean>>;
export type GovernanceDecision = "approve" | "reject";

export function evaluateGovernanceAudit(
  contract: ApiGovernanceContract,
  answers: GovernanceAnswers,
  decision: GovernanceDecision,
) {
  const missing = GOVERNANCE_RULES.filter((rule) => answers[rule.id] === undefined);
  const incorrect = GOVERNANCE_RULES.filter(
    (rule) => answers[rule.id] !== undefined && answers[rule.id] !== contract.rules[rule.id].compliant,
  );
  const expectedDecision: GovernanceDecision = GOVERNANCE_RULES.every((rule) => contract.rules[rule.id].compliant)
    ? "approve"
    : "reject";
  return {
    missing,
    incorrect,
    expectedDecision,
    correct: missing.length === 0 && incorrect.length === 0 && decision === expectedDecision,
  };
}

// Contratos OpenAPI auditados com sucesso (persistidos neste navegador) ------------------------------

export const GOVERNANCE_AUDITS_STORAGE_KEY = "devlife.governance_audits.v1";

export interface StoredContractAudit {
  contractId: string;
  auditedAt: string;
  attempts: number;
}

export function loadAuditedContracts(): Record<string, StoredContractAudit> {
  if (typeof window === "undefined" || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(GOVERNANCE_AUDITS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const audits: Record<string, StoredContractAudit> = {};
    for (const contract of API_GOVERNANCE_CONTRACTS) {
      const entry = (parsed as Record<string, Partial<StoredContractAudit> | null>)[contract.id];
      if (entry && typeof entry.auditedAt === "string" && !Number.isNaN(Date.parse(entry.auditedAt))) {
        audits[contract.id] = {
          contractId: contract.id,
          auditedAt: entry.auditedAt,
          attempts: typeof entry.attempts === "number" && entry.attempts >= 1 ? Math.floor(entry.attempts) : 1,
        };
      }
    }
    return audits;
  } catch (error) {
    console.error("[devlife] Não foi possível ler o histórico de auditorias OpenAPI:", error);
    return {};
  }
}

export function recordSuccessfulAudit(contractId: string, attempts = 1, date = new Date()): void {
  if (!API_GOVERNANCE_CONTRACTS.some((contract) => contract.id === contractId)) {
    throw new Error(`Contrato desconhecido: ${contractId}`);
  }
  const audits = loadAuditedContracts();
  audits[contractId] = { contractId, auditedAt: date.toISOString(), attempts: Math.max(1, Math.floor(attempts)) };
  window.localStorage.setItem(GOVERNANCE_AUDITS_STORAGE_KEY, JSON.stringify(audits));
}

export function getAuditedContractsSummary(): { auditedCount: number; totalCount: number } {
  return {
    auditedCount: Object.keys(loadAuditedContracts()).length,
    totalCount: API_GOVERNANCE_CONTRACTS.length,
  };
}
