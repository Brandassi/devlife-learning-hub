import contracts from "../data/openapiContracts.json";
import {
  dropClearedRecords,
  getPendingRemovals,
  newerOf,
  pullGovernanceRecords,
  pushGovernanceRecords,
  scheduleGovernanceSync,
  settleRemovals,
} from "./governanceSync";

export type GovernanceRuleId = "rest" | "versioning" | "correlation" | "problemDetails" | "security";

export interface GovernanceRule {
  id: GovernanceRuleId;
  label: string;
  question: string;
}

export interface GovernanceRuleResult {
  compliant: boolean;
  line: number | null;
  notes: string;
  explanation: string;
}

export interface ApiGovernanceContract {
  id: string;
  title: string;
  squad: string;
  version: string;
  summary: string;
  description: string;
  yaml: string;
  expectedVerdict: "APPROVE" | "REJECT";
  rules: Record<GovernanceRuleId, GovernanceRuleResult>;
  suggestedFix: string;
}

export const GOVERNANCE_RULES: readonly GovernanceRule[] = [
  { id: "rest", label: "REST", question: "O caminho representa um recurso e usa um método HTTP adequado?" },
  { id: "versioning", label: "Versionamento", question: "O caminho da API identifica sua versão?" },
  { id: "correlation", label: "Rastreabilidade", question: "A operação documenta o header X-Correlation-Id?" },
  { id: "problemDetails", label: "Erros", question: "A resposta de erro 400 usa application/problem+json com campos de problema?" },
  { id: "security", label: "Segurança", question: "O contrato exige autenticação segura documentada?" },
];

export const API_GOVERNANCE_CONTRACTS: readonly ApiGovernanceContract[] = contracts.map((item): ApiGovernanceContract => {
  if (item.expectedVerdict !== "APPROVE" && item.expectedVerdict !== "REJECT") throw new Error(`Veredito inválido no contrato ${item.id}`);
  const enrich = (rule: { compliant: boolean; line: number | null; notes: string }): GovernanceRuleResult => ({ ...rule, explanation: rule.notes });
  return {
    ...item, description: item.summary, expectedVerdict: item.expectedVerdict,
    rules: {
      rest: enrich(item.rules.rest), versioning: enrich(item.rules.versioning),
      correlation: enrich(item.rules.correlation), problemDetails: enrich(item.rules.problemDetails),
      security: enrich(item.rules.security),
    },
  };
});

export function getGovernanceContracts(): readonly ApiGovernanceContract[] {
  return API_GOVERNANCE_CONTRACTS;
}

export function getGovernanceContract(id: string): ApiGovernanceContract | undefined {
  return API_GOVERNANCE_CONTRACTS.find((contract) => contract.id === id);
}

export function lintGovernanceContract(contract: ApiGovernanceContract) {
  const findings = GOVERNANCE_RULES.map((rule) => ({ ...rule, ...contract.rules[rule.id] }));
  const errors = findings.filter((rule) => !rule.compliant).length;
  return { findings, errors, warnings: 0, successes: findings.length - errors, score: Math.round((findings.length - errors) / findings.length * 100) };
}

export function getGovernanceComplianceScore(contract: ApiGovernanceContract): number {
  return lintGovernanceContract(contract).score;
}

export function buildContractAuditReport(contract: ApiGovernanceContract): string {
  const result = lintGovernanceContract(contract);
  return [
    "Laudo de Auditoria de Contrato OpenAPI",
    `Contrato: ${contract.title} (${contract.id})`,
    `Squad: ${contract.squad}`,
    `OpenAPI: ${contract.version}`,
    `Parecer: ${contract.expectedVerdict === "APPROVE" ? "Aprovar" : "Solicitar ajustes"}`,
    `Conformidade: ${result.score}%`,
    "",
    "Resultados por regra:",
    ...result.findings.map((item) => `- ${item.label}: ${item.compliant ? "Conforme" : `Infração (linha ${item.line})`} — ${item.notes}`),
    "",
    "Sugestão de correção em YAML:",
    contract.suggestedFix,
    "",
    "Simulação didática baseada no catálogo; valide o contrato e as políticas em sua esteira real.",
  ].join("\n");
}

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

// Contratos OpenAPI auditados com sucesso ------------------------------------------------------------------------
//
// O localStorage é o cache imediato; cada auditoria também é enviada, em segundo plano, à ponte Java (MySQL), para a
// liderança ver as métricas de qualquer dispositivo. Ver governanceSync.ts.

export const GOVERNANCE_AUDITS_STORAGE_KEY = "devlife.governance_audits.v1";
const auditListeners = new Set<() => void>();

export function subscribeToAuditedContracts(listener: () => void): () => void {
  auditListeners.add(listener);
  return () => { auditListeners.delete(listener); };
}

function notifyAuditedContracts(): void {
  auditListeners.forEach((listener) => listener());
}

export interface StoredContractAudit {
  contractId: string;
  auditedAt: string;
  attempts: number;
}

// Só valem auditorias de contratos do catálogo, com data válida.
function normalizeAudits(parsed: unknown): Record<string, StoredContractAudit> {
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
}

function auditsFromList(list: readonly unknown[]): Record<string, StoredContractAudit> {
  const byId: Record<string, unknown> = {};
  for (const item of list) {
    const id = (item as { contractId?: unknown } | null)?.contractId;
    if (typeof id === "string") {
      byId[id] = item;
    }
  }
  return normalizeAudits(byId);
}

export function loadAuditedContracts(): Record<string, StoredContractAudit> {
  if (typeof window === "undefined" || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(GOVERNANCE_AUDITS_STORAGE_KEY);
    return normalizeAudits(raw ? JSON.parse(raw) : {});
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
  notifyAuditedContracts();
  void syncAuditedContracts();
}

export function summarizeAudits(audits: readonly unknown[]): { auditedCount: number; totalCount: number } {
  return { auditedCount: audits.length, totalCount: API_GOVERNANCE_CONTRACTS.length };
}

export function getAuditedContractsSummary(): { auditedCount: number; totalCount: number } {
  return summarizeAudits(Object.values(loadAuditedContracts()));
}

// Envia o que este dispositivo tem e traz o que a ponte tem (carga inicial e cada auditoria). A auditoria mais nova
// vence a outra cópia de si mesma, e o que a ponte diz que foi limpo some também daqui.
export function syncAuditedContracts(): Promise<void> {
  return scheduleGovernanceSync("audits", async () => {
    const removed = getPendingRemovals("audits");
    const local = loadAuditedContracts();
    const reply = await pushGovernanceRecords("audits", Object.values(local), removed);
    const remote = auditsFromList(reply.records);

    settleRemovals("audits", removed.map((entry) => entry.id));

    const joined = { ...local };
    for (const audit of Object.values(remote)) {
      joined[audit.contractId] = newerOf(local[audit.contractId], audit, (item) => item.auditedAt);
    }

    const merged = dropClearedRecords(joined, reply.removed, (item) => item.auditedAt).records;

    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      window.localStorage.setItem(GOVERNANCE_AUDITS_STORAGE_KEY, JSON.stringify(merged));
      notifyAuditedContracts();
    }
  });
}

// As auditorias de uma pessoa, como a ponte as guarda: é o que a liderança lê para o colaborador selecionado.
export async function fetchAuditedContractsFor(userId: string): Promise<StoredContractAudit[]> {
  return Object.values(auditsFromList((await pullGovernanceRecords("audits", userId)).records));
}
