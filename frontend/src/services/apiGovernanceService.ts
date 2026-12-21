import contracts from "../data/openapiContracts.json";
import { parseDocument } from "yaml";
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

export type OpenApiFindingLevel = "error" | "warning" | "good-practice";

export interface OpenApiAuditFinding {
  id: string;
  title: string;
  level: OpenApiFindingLevel;
  compliant: boolean;
  what: string;
  why: string;
  how: string;
  example?: string;
}

export type OpenApiAuditStatus = "empty" | "invalid-syntax" | "invalid-contract" | "audited";

export interface OpenApiAuditResult {
  status: OpenApiAuditStatus;
  title: string;
  message?: string;
  findings: OpenApiAuditFinding[];
  errors: number;
  warnings: number;
  successes: number;
  score: number;
}

const OPENAPI_METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
const VERB_PATH_SEGMENT = /^(?:search|find|create|update|delete|remove|list|fetch|get|set|process|run|execute|validate|send|generate|cancel|approve|reject)(?:[-_A-Z]|$)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function auditFinding(
  id: string,
  title: string,
  compliant: boolean,
  level: OpenApiFindingLevel,
  what: string,
  why: string,
  how: string,
  example?: string,
): OpenApiAuditFinding {
  return { id, title, level: compliant ? "good-practice" : level, compliant, what, why, how, ...(example ? { example } : {}) };
}

function summarizeOpenApiAudit(
  status: OpenApiAuditStatus,
  title: string,
  findings: OpenApiAuditFinding[],
  message?: string,
): OpenApiAuditResult {
  const errors = findings.filter((finding) => !finding.compliant && finding.level === "error").length;
  const warnings = findings.filter((finding) => !finding.compliant && finding.level === "warning").length;
  const successes = findings.filter((finding) => finding.compliant).length;
  return {
    status,
    title,
    ...(message ? { message } : {}),
    findings,
    errors,
    warnings,
    successes,
    score: findings.length === 0 ? 0 : Math.round((successes / findings.length) * 100),
  };
}

function invalidOpenApiResult(
  status: "invalid-syntax" | "invalid-contract",
  title: string,
  message: string,
  guidance?: { why: string; how: string },
): OpenApiAuditResult {
  const syntax = status === "invalid-syntax";
  return summarizeOpenApiAudit(status, title, [{
    id: syntax ? "syntax" : "structure",
    title: syntax ? "Sintaxe inválida" : "Contrato OpenAPI incompleto",
    level: "error",
    compliant: false,
    what: message,
    why: guidance?.why ?? (syntax
      ? "O parser não consegue ler o documento; sem uma estrutura válida, nenhuma regra de governança pode ser verificada."
      : "O documento precisa declarar a versão OpenAPI 3.x, informações do serviço e um objeto de caminhos antes da auditoria."),
    how: guidance?.how ?? (syntax
      ? "Corrija a linha e a coluna indicadas, valide a indentação YAML ou os separadores JSON e execute a auditoria novamente."
      : "Inclua `openapi`, `info.title`, `info.version` e `paths` no documento."),
    example: syntax ? undefined : 'openapi: "3.1.0"\ninfo: { title: Catálogo, version: "1.0.0" }\npaths: {}',
  }], message);
}

function operationEntries(paths: Record<string, unknown>): Array<{
  path: string;
  pathItem: Record<string, unknown>;
  operation: Record<string, unknown>;
}> {
  const entries: Array<{ path: string; pathItem: Record<string, unknown>; operation: Record<string, unknown> }> = [];
  for (const [path, rawPathItem] of Object.entries(paths)) {
    if (!isRecord(rawPathItem)) continue;
    for (const [method, rawOperation] of Object.entries(rawPathItem)) {
      if (OPENAPI_METHODS.has(method.toLowerCase()) && isRecord(rawOperation)) {
        entries.push({ path, pathItem: rawPathItem, operation: rawOperation });
      }
    }
  }
  return entries;
}

function hasCorrelationHeader(
  parameters: unknown,
  securitySchemes: Record<string, unknown>,
): boolean {
  if (!Array.isArray(parameters)) return false;
  return parameters.some((parameter) => {
    if (!isRecord(parameter)) return false;
    if (typeof parameter.$ref === "string") {
      const name = parameter.$ref.match(/^#\/components\/parameters\/(.+)$/)?.[1];
      const resolved = name ? securitySchemes[name] : null;
      return isRecord(resolved) && resolved.in === "header" &&
        typeof resolved.name === "string" && resolved.name.toLowerCase() === "x-correlation-id";
    }
    return parameter.in === "header" &&
      typeof parameter.name === "string" && parameter.name.toLowerCase() === "x-correlation-id";
  });
}

function hasProblemDetails(response: unknown): boolean {
  if (!isRecord(response) || !isRecord(response.content)) return false;
  const problem = response.content["application/problem+json"];
  if (!isRecord(problem) || !isRecord(problem.schema)) return false;
  const properties = problem.schema.properties;
  return isRecord(properties) && ["type", "title", "status", "detail"].every((key) => key in properties);
}

function operationUsesBearerSecurity(
  operation: Record<string, unknown>,
  rootSecurity: unknown,
  schemes: Record<string, unknown>,
): boolean {
  const requirements = operation.security === undefined ? rootSecurity : operation.security;
  if (!Array.isArray(requirements) || requirements.length === 0) return false;
  const bearerNames = new Set(Object.entries(schemes)
    .filter(([, scheme]) => isRecord(scheme) && scheme.type === "http" && scheme.scheme === "bearer")
    .map(([name]) => name));
  return requirements.every((requirement) =>
    isRecord(requirement) && Object.keys(requirement).some((name) => bearerNames.has(name)),
  );
}

export function auditOpenApiSource(source: string): OpenApiAuditResult {
  if (source.trim() === "") {
    return summarizeOpenApiAudit("empty", "Contrato colado", [], "Cole um contrato OpenAPI em YAML ou JSON para iniciar.");
  }
  if (source.length > 1_000_000) {
    return invalidOpenApiResult(
      "invalid-contract",
      "Contrato colado",
      "O documento excede o limite de 1 MB.",
      {
        why: "Limitar o tamanho evita uma análise excessivamente demorada no navegador.",
        how: "Reduza o documento para menos de 1 MB e execute a auditoria novamente.",
      },
    );
  }

  let document;
  let parsed: unknown;
  try {
    document = parseDocument(source, { prettyErrors: true, uniqueKeys: true, strict: true });
    if (document.errors.length > 0) {
      return invalidOpenApiResult("invalid-syntax", "Contrato colado", document.errors[0].message);
    }
    parsed = document.toJS({ maxAliasCount: 0 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível interpretar o documento.";
    return invalidOpenApiResult("invalid-syntax", "Contrato colado", message);
  }

  const root = isRecord(parsed) ? parsed : null;
  const info = root && isRecord(root.info) ? root.info : null;
  const title = typeof info?.title === "string" && info.title.trim() ? info.title.trim() : "Contrato colado";
  const paths = root && isRecord(root.paths) ? root.paths : null;
  if (
    !root ||
    typeof root.openapi !== "string" ||
    !/^3\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(root.openapi) ||
    !info ||
    typeof info.title !== "string" ||
    typeof info.version !== "string" ||
    !paths
  ) {
    return invalidOpenApiResult("invalid-contract", title, "O documento não contém uma estrutura OpenAPI 3.x completa.");
  }

  const operations = operationEntries(paths);
  const pathKeys = Object.keys(paths);
  const unversionedPath = pathKeys.find((path) => !/(?:^|\/)v\d+(?:\/|$)/i.test(path));
  const serverUrls = Array.isArray(root.servers)
    ? root.servers.flatMap((server) => isRecord(server) && typeof server.url === "string" ? [server.url] : [])
    : [];
  const versionedServer = serverUrls.some((url) => /(?:^|\/)v\d+(?:\/|$)/i.test(url));
  const badPath = pathKeys.find((path) => path.split("/").some((segment) => VERB_PATH_SEGMENT.test(segment)));
  const components = isRecord(root.components) ? root.components : {};
  const parameterComponents = isRecord(components.parameters) ? components.parameters : {};
  const schemes = isRecord(components.securitySchemes) ? components.securitySchemes : {};
  const missingCorrelation = operations.some(({ pathItem, operation }) =>
    !hasCorrelationHeader(
      [
        ...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []),
        ...(Array.isArray(operation.parameters) ? operation.parameters : []),
      ],
      parameterComponents,
    ),
  );
  const missingProblemDetails = operations.some(({ operation }) => {
    const responses = isRecord(operation.responses) ? operation.responses : {};
    const clientErrors = Object.entries(responses).filter(([code]) => /^4\d\d$/.test(code));
    return clientErrors.length === 0 || clientErrors.some(([, response]) => !hasProblemDetails(response));
  });
  const missingSecurity = operations.some(({ operation }) =>
    !operationUsesBearerSecurity(operation, root.security, schemes),
  );
  const restCompliant = !badPath && operations.length > 0;
  const versionCompliant = pathKeys.length > 0 && (!unversionedPath || versionedServer);
  const correlationCompliant = operations.length > 0 && !missingCorrelation;
  const problemCompliant = operations.length > 0 && !missingProblemDetails;
  const securityCompliant = operations.length > 0 && !missingSecurity;
  const findings = [
    auditFinding(
      "rest", "Caminhos REST", restCompliant, "error",
      badPath ? `O caminho "${badPath}" contém um verbo de ação.` : restCompliant ? "Os caminhos representam recursos e usam métodos HTTP para as ações." : "O contrato não declara operações HTTP para avaliar.",
      "Nomes de recursos mantêm a API previsível e permitem que os métodos HTTP expressem a ação.",
      "Use substantivos no caminho e reserve a ação para GET, POST, PUT, PATCH ou DELETE.",
      badPath ? `${badPath} → /v1/produtos (GET)` : undefined,
    ),
    auditFinding(
      "versioning", "Versionamento", versionCompliant, "error",
      versionCompliant ? "A versão da API está identificada no caminho ou na URL do servidor." : `O caminho "${unversionedPath ?? "(sem caminho)"}" não identifica uma versão da API.`,
      "Uma versão explícita permite evoluir contratos sem quebrar clientes existentes.",
      "Inclua `/v1` na URL-base do servidor ou em cada caminho.",
      'servers:\n  - url: /api/v1',
    ),
    auditFinding(
      "correlation", "Rastreabilidade", correlationCompliant, "warning",
      correlationCompliant ? "Todas as operações documentam o header X-Correlation-Id." : "Uma ou mais operações não documentam o header X-Correlation-Id.",
      "O identificador permite relacionar uma chamada às entradas de log e investigar falhas distribuídas.",
      "Declare `X-Correlation-Id` como parâmetro de header nas operações ou em cada caminho.",
      'parameters:\n  - name: X-Correlation-Id\n    in: header\n    required: false\n    schema: { type: string }',
    ),
    auditFinding(
      "problemDetails", "Formato de erros", problemCompliant, "warning",
      problemCompliant ? "As respostas 4xx usam application/problem+json com os campos essenciais." : "Uma ou mais operações não documentam respostas 4xx com application/problem+json e os campos type, title, status e detail.",
      "Um formato consistente ajuda clientes a interpretar e apresentar erros sem depender de mensagens específicas.",
      "Documente uma resposta 4xx com media type application/problem+json e os quatro campos essenciais.",
      'content:\n  application/problem+json:\n    schema:\n      properties: { type: { type: string }, title: { type: string }, status: { type: integer }, detail: { type: string } }',
    ),
    auditFinding(
      "security", "Autenticação", securityCompliant, "error",
      securityCompliant ? "Todas as operações exigem um esquema HTTP Bearer documentado." : "Uma ou mais operações não exigem um esquema HTTP Bearer documentado.",
      "Sem autenticação declarada, ferramentas e consumidores não conseguem identificar quais chamadas são protegidas.",
      "Declare um esquema `http` com `scheme: bearer` em components.securitySchemes e aplique-o globalmente ou por operação.",
      'components:\n  securitySchemes:\n    bearerAuth: { type: http, scheme: bearer }\nsecurity:\n  - bearerAuth: []',
    ),
  ];

  return summarizeOpenApiAudit("audited", title, findings);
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
export const OPENAPI_AUDIT_HISTORY_KEY = "devlife.openapi_audit_history.v1";
const OPENAPI_AUDIT_HISTORY_LIMIT = 20;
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

export interface StoredOpenApiAudit {
  contractTitle: string;
  auditedAt: string;
  status: Exclude<OpenApiAuditStatus, "empty">;
  errors: number;
  warnings: number;
  successes: number;
  score: number;
}

export function loadOpenApiAuditHistory(): StoredOpenApiAudit[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(OPENAPI_AUDIT_HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is StoredOpenApiAudit =>
      isRecord(entry) &&
      typeof entry.contractTitle === "string" &&
      typeof entry.auditedAt === "string" &&
      !Number.isNaN(Date.parse(entry.auditedAt)) &&
      (entry.status === "invalid-syntax" || entry.status === "invalid-contract" || entry.status === "audited") &&
      [entry.errors, entry.warnings, entry.successes, entry.score].every((value) => Number.isSafeInteger(value) && Number(value) >= 0),
    ).slice(0, OPENAPI_AUDIT_HISTORY_LIMIT) as StoredOpenApiAudit[];
  } catch (error) {
    console.error("[devlife] Não foi possível ler o histórico da auditoria OpenAPI:", error);
    return [];
  }
}

export function recordOpenApiAuditHistory(result: OpenApiAuditResult, date = new Date()): void {
  if (result.status === "empty") return;
  const history: StoredOpenApiAudit[] = [{
    contractTitle: result.title,
    auditedAt: date.toISOString(),
    status: result.status,
    errors: result.errors,
    warnings: result.warnings,
    successes: result.successes,
    score: result.score,
  }, ...loadOpenApiAuditHistory()].slice(0, OPENAPI_AUDIT_HISTORY_LIMIT);
  window.localStorage.setItem(OPENAPI_AUDIT_HISTORY_KEY, JSON.stringify(history));
  notifyAuditedContracts();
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
