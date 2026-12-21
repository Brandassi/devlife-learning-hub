import incidentScenarios from "../data/incidentScenarios.json";
import { recordEngineeringActivities } from "./engineeringActivityService";
import {
  dropClearedRecords,
  getPendingRemovals,
  newerOf,
  pullGovernanceRecords,
  pushGovernanceRecords,
  scheduleGovernanceSync,
  settleRemovals,
} from "./governanceSync";

export type IncidentLevel = "BÁSICO" | "INTERMEDIÁRIO" | "AVANÇADO";
export type IncidentSeverity = "P1 - CRÍTICO" | "P2 - ALTO" | "P3 - MÉDIO";
export type IncidentDifficultyFilter = "TODAY" | "ALL" | "BÁSICO" | "AVANÇADO";

export const INCIDENT_SEVERITY_INFO: Record<IncidentSeverity, { label: string; accessibleLabel: string; description: string }> = {
  "P1 - CRÍTICO": {
    label: "P1 · Crítico",
    accessibleLabel: "Prioridade 1 (P1), crítico",
    description: "impacto crítico; exige resposta imediata",
  },
  "P2 - ALTO": {
    label: "P2 · Alto",
    accessibleLabel: "Prioridade 2 (P2), alto",
    description: "impacto alto; exige atuação prioritária",
  },
  "P3 - MÉDIO": {
    label: "P3 · Médio",
    accessibleLabel: "Prioridade 3 (P3), médio",
    description: "impacto moderado; tratar conforme a fila",
  },
};

const INCIDENT_MODULE_LABELS: Record<string, string> = {
  collections: "Coleções Java",
  exceptions: "Tratamento de exceções",
  fundamentals: "Fundamentos de APIs",
  io: "Entrada e saída de dados",
  jdbc: "Banco de dados e JDBC",
  threads: "Concorrência e threads",
};

const INCIDENT_SERVICE_LABELS: Record<string, string> = {
  "api-busca-catalogo": "Busca de catálogo",
  "api-pagamentos-checkout": "Pagamentos e checkout",
  "api-checkout": "Checkout",
  "api-gateway-catalogo": "Gateway de catálogo",
  "api-carrinho-frete": "Carrinho e frete",
  "api-carne-digital": "Carnê digital",
  "api-pix": "Pagamentos por Pix",
  "api-estoque": "Estoque",
  "api-catalogo-omnichannel": "Catálogo omnicanal",
  "api-pix-retry": "Retentativas de Pix",
  "api-reserva-estoque": "Reserva de estoque",
  "api-catalogo-cache": "Cache de catálogo",
  "ms-pedidos": "Pedidos",
  "ms-checkout": "Checkout",
  "ms-catalogo": "Catálogo",
  "ms-estoque": "Estoque",
  "ms-autenticacao": "Autenticação",
  "ms-pagamentos": "Pagamentos",
  "ms-lojas": "Lojas",
  "api-catalogo": "Catálogo",
  "ms-carne": "Carnê digital",
  "ms-promocoes": "Promoções",
  "ms-conciliacao": "Conciliação",
  "ms-frete": "Frete",
  "ms-boletos": "Boletos",
  "ms-carrinho": "Carrinho",
  "ms-sessao": "Sessões",
  "ms-fila-pedidos": "Fila de pedidos",
};

export function incidentModuleLabel(moduleId: string): string {
  return INCIDENT_MODULE_LABELS[moduleId] ?? moduleId;
}

export function incidentServiceLabel(serviceId: string): string {
  return INCIDENT_SERVICE_LABELS[serviceId] ?? serviceId;
}

export interface IncidentOption {
  id: string;
  text: string;
  isRootCause: boolean;
  explanation: string;
}

export interface IncidentPayloadSnippet {
  method: "GET" | "POST" | "PUT" | "DELETE";
  endpoint: string;
  headers: Record<string, string>;
  requestBody?: string;
  responseStatus: number;
  responseHeaders?: Record<string, string>;
  responseBody: string;
}

export interface IncidentScenario {
  id: string;
  ticketNumber: string;
  title: string;
  level: IncidentLevel;
  severity: IncidentSeverity;
  serviceName: string;
  simpleContext: string;
  governanceRule: string;
  aiPromptTemplate: string;
  rawLogSnippet: string;
  culpritLineFragment: string;
  question: string;
  hints: readonly [string, string, string];
  options: IncidentOption[];
  recommendedFix: string;
  relatedPlaybookModule: string;
  recommendedConceptId?: string;
  recommendedConceptTitle?: string;
  payloadSnippet?: IncidentPayloadSnippet;
}

export interface StoredIncidentResolution {
  scenarioId: string;
  selectedOptionId: string;
  resolved: boolean;
  attempts: number;
  resolvedAt: string;
  attemptsKnown?: boolean;
}

export const INCIDENT_LAB_STORAGE_KEY = "devlife.incident_lab.v1";

function aiPrompt(ticketNumber: string, context: string, logs: string): string {
  return `Atue como uma pessoa mentora de engenharia de software. Estou aprendendo Java e governança de APIs no contexto de um e-commerce como Casas Bahia.\n\nChamado: ${ticketNumber}\nContexto: ${context}\n\nLogs:\n${logs}\n\nExplique em português simples, sem presumir que conheço jargões:\n1. O que aconteceu e qual linha indica a causa provável?\n2. Qual é a causa raiz e como ela provoca o problema para o cliente?\n3. Qual regra de governança de APIs ou boa prática Java evita isso?\n4. Sugira um ajuste seguro e explique como eu poderia testá-lo.\nNão invente informações que não aparecem nos logs; indique o que ainda precisaria ser investigado.`;
}

function incidentHeaders(headers: object): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value !== "string") throw new Error(`Cabeçalho inválido: ${name}`);
    result[name] = value;
  }
  return result;
}

function isIncidentHints(value: unknown): value is readonly [string, string, string] {
  return Array.isArray(value) && value.length === 3 &&
    value.every((hint) => typeof hint === "string" && hint.trim().length > 0);
}

export const INCIDENT_SCENARIOS: readonly IncidentScenario[] = incidentScenarios.map((item): IncidentScenario => {
  const severityMap = { CRITICAL: "P1 - CRÍTICO", HIGH: "P2 - ALTO", MEDIUM: "P3 - MÉDIO" } as const;
  if (!(item.severity in severityMap)) throw new Error(`Severidade inválida no incidente ${item.id}`);
  if (item.level !== "BÁSICO" && item.level !== "INTERMEDIÁRIO" && item.level !== "AVANÇADO") throw new Error(`Nível inválido no incidente ${item.id}`);
  if (!isIncidentHints(item.hints)) throw new Error(`O incidente ${item.id} precisa conter exatamente três pistas não vazias`);
  const http = item.httpInspection;
  if (http.method !== "GET" && http.method !== "POST" && http.method !== "PUT" && http.method !== "DELETE") throw new Error(`Método HTTP inválido no incidente ${item.id}`);
  const severity = severityMap[item.severity as keyof typeof severityMap];
  return {
    id: item.id, ticketNumber: item.ticketNumber, title: item.title, level: item.level, severity,
    serviceName: item.serviceName, simpleContext: item.contextDescription, governanceRule: item.governanceRuleViolated,
    aiPromptTemplate: aiPrompt(item.ticketNumber, item.contextDescription, item.rawLogSnippet),
    rawLogSnippet: item.rawLogSnippet, culpritLineFragment: item.culpritLine, question: item.question, hints: item.hints,
    options: item.options, recommendedFix: item.recommendedFix, relatedPlaybookModule: item.relatedPlaybookModule,
    recommendedConceptId: item.relatedConceptId, recommendedConceptTitle: item.recommendedConceptTitle,
    payloadSnippet: { method: http.method, endpoint: http.url, headers: incidentHeaders(http.headers), requestBody: http.payload || undefined,
      responseStatus: http.responseStatus, responseHeaders: http.responseHeaders ? incidentHeaders(http.responseHeaders) : undefined, responseBody: http.responseError },
  };
});

export function getIncidentScenarios(): readonly IncidentScenario[] {
  return INCIDENT_SCENARIOS;
}

export function getIncidentDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function getDailyIncidentScenarioForDay(today: string, history: DailyIncidentHistory = {}): IncidentScenario {
  const recorded = INCIDENT_SCENARIOS.find((scenario) => scenario.id === history[today]);
  if (recorded) return recorded;
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = (hash << 5) - hash + today.charCodeAt(i);
    hash |= 0;
  }
  return INCIDENT_SCENARIOS[Math.abs(hash) % INCIDENT_SCENARIOS.length];
}

export function getDailyIncidentScenario(date = new Date(), history: DailyIncidentHistory = {}): IncidentScenario {
  return getDailyIncidentScenarioForDay(getIncidentDate(date), history);
}

export function filterIncidentScenarios(
  scenarios: readonly IncidentScenario[],
  filters: {
    query: string;
    severity: string;
    module: string;
    difficulty: IncidentDifficultyFilter;
    dailyScenarioId: string;
  },
): IncidentScenario[] {
  const search = filters.query.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return scenarios.filter((scenario) => {
    if (search && ![
      scenario.ticketNumber,
      scenario.title,
      scenario.serviceName,
      incidentServiceLabel(scenario.serviceName),
      scenario.simpleContext,
      scenario.relatedPlaybookModule,
      incidentModuleLabel(scenario.relatedPlaybookModule),
    ].some((value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(search))) {
      return false;
    }
    if (filters.severity !== "ALL" && scenario.severity !== filters.severity) return false;
    if (filters.module !== "ALL" && scenario.relatedPlaybookModule !== filters.module) return false;
    if (filters.difficulty === "TODAY") return scenario.id === filters.dailyScenarioId;
    if (filters.difficulty === "BÁSICO") return scenario.level === "BÁSICO";
    if (filters.difficulty === "AVANÇADO") return scenario.level !== "BÁSICO";
    return true;
  });
}

export function updateIncidentSearchParams(
  current: URLSearchParams,
  updates: Record<string, string | null>,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === "ALL" || value === "") next.delete(key);
    else next.set(key, value);
  }
  return next;
}

export const DAILY_INCIDENT_STREAK_KEY = "devlife.daily_incident_streak.v1";
export type DailyIncidentHistory = Record<string, string>;

export function getDailyIncidentHistory(): DailyIncidentHistory {
  const raw = window.localStorage.getItem(DAILY_INCIDENT_STREAK_KEY);
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      Object.entries(parsed).some(([date, id]) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof id !== "string")) {
    throw new Error("O histórico de resoluções diárias salvo está inválido.");
  }
  return parsed as DailyIncidentHistory;
}

export function recordDailyIncident(scenarioId: string, date = new Date()): void {
  const history = getDailyIncidentHistory();
  if (getDailyIncidentScenario(date, history).id !== scenarioId) {
    throw new Error("Este não é o chamado prioritário de hoje.");
  }
  history[getIncidentDate(date)] = scenarioId;
  window.localStorage.setItem(DAILY_INCIDENT_STREAK_KEY, JSON.stringify(history));
  void syncIncidentResolutions();
}

export function getDailyIncidentStreak(history: DailyIncidentHistory, date: Date | string = new Date()): number {
  let day = typeof date === "string" ? date : getIncidentDate(date);
  if (!history[day]) day = dayBefore(day);
  let streak = 0;
  while (history[day]) {
    streak += 1;
    day = dayBefore(day);
  }
  return streak;
}

const listeners = new Set<() => void>();
let revision = 0;
let cachedSnapshot: {
  revision: number;
  map: Record<string, StoredIncidentResolution>;
} | null = null;

export function subscribeToIncidentLab(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyIncidentListeners(): void {
  revision += 1;
  cachedSnapshot = null;
  listeners.forEach((listener) => listener());
}

export function getIncidentResolutions(): Record<string, StoredIncidentResolution> {
  if (cachedSnapshot && cachedSnapshot.revision === revision) {
    return cachedSnapshot.map;
  }

  let loaded: Record<string, StoredIncidentResolution> = {};
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(INCIDENT_LAB_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          loaded = Object.fromEntries(
            Object.entries(parsed as Record<string, StoredIncidentResolution>).map(([id, resolution]) => [
              id,
              {
                ...resolution,
                attemptsKnown: typeof resolution?.attempts === "number" && resolution.attempts >= 1
                  ? (resolution.attemptsKnown ?? true)
                  : false,
              },
            ]),
          );
        }
      }
    } catch {
      // Ignore storage read errors.
    }
  }

  cachedSnapshot = { revision, map: loaded };
  return loaded;
}

export function recordIncidentDiagnosis(
  scenarioId: string,
  selectedOptionId: string,
): { option: IncidentOption; resolution: StoredIncidentResolution } | null {
  const selectedScenario = INCIDENT_SCENARIOS.find((item) => item.id === scenarioId);
  const selectedOption = selectedScenario?.options.find((item) => item.id === selectedOptionId);
  if (!selectedScenario || !selectedOption) {
    return null;
  }

  const current = getIncidentResolutions();
  const previous = current[selectedScenario.id];
  const resolution: StoredIncidentResolution = {
    scenarioId: selectedScenario.id,
    selectedOptionId: selectedOption.id,
    resolved: selectedOption.isRootCause,
    attempts: (previous?.attempts ?? 0) + 1,
    resolvedAt: new Date().toISOString(),
    attemptsKnown: true,
  };

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        INCIDENT_LAB_STORAGE_KEY,
        JSON.stringify({ ...current, [selectedScenario.id]: resolution }),
      );
      if (!previous) recordEngineeringActivities([`${selectedOption.isRootCause ? "first-ok" : "first-error"}.${selectedScenario.id}`]);
    } catch (error) {
      console.error("[devlife] Não foi possível salvar o diagnóstico ou sua primeira tentativa:", error);
    }
  }

  notifyIncidentListeners();
  void syncIncidentResolutions();
  return { option: selectedOption, resolution };
}

// Sincronização com a ponte Java (MySQL) -----------------------------------------------------------------------
//
// O localStorage é o cache imediato; cada diagnóstico (e a sequência diária) também é enviado em segundo plano para a
// liderança ver as métricas de qualquer dispositivo.

// A resolução como a ponte a guarda.
export interface IncidentResolutionRecord {
  incidentId: string;
  selectedOption: string;
  isCorrect: boolean;
  attempts: number;
  resolvedAt: string;
}

export function toIncidentRecord(resolution: StoredIncidentResolution): IncidentResolutionRecord {
  return {
    incidentId: resolution.scenarioId,
    selectedOption: resolution.selectedOptionId,
    isCorrect: resolution.resolved,
    attempts: resolution.attempts,
    resolvedAt: resolution.resolvedAt,
  };
}

// Só entram os registros que o catálogo conhece e que estão completos: o resto nunca vai ao servidor.
function isUsableResolution(scenarioId: string, value: Partial<StoredIncidentResolution> | null | undefined): value is StoredIncidentResolution {
  return (
    INCIDENT_SCENARIOS.some((scenario) => scenario.id === scenarioId) &&
    typeof value?.selectedOptionId === "string" &&
    typeof value.resolved === "boolean" &&
    typeof value.resolvedAt === "string" &&
    !Number.isNaN(Date.parse(value.resolvedAt))
  );
}

export function incidentResolutionsFromList(list: readonly unknown[]): Record<string, StoredIncidentResolution> {
  const resolutions: Record<string, StoredIncidentResolution> = {};

  for (const item of list) {
    const record = item as Partial<IncidentResolutionRecord> | null;
    const candidate: Partial<StoredIncidentResolution> = {
      scenarioId: record?.incidentId,
      selectedOptionId: record?.selectedOption,
      resolved: record?.isCorrect,
      attempts: typeof record?.attempts === "number" && record.attempts >= 1 ? Math.floor(record.attempts) : 1,
      attemptsKnown: typeof record?.attempts === "number" && record.attempts >= 1,
      resolvedAt: record?.resolvedAt,
    };

    if (typeof record?.incidentId === "string" && isUsableResolution(record.incidentId, candidate)) {
      resolutions[record.incidentId] = candidate;
    }
  }

  return resolutions;
}

export function summarizeIncidentResolutions(
  resolutions: readonly Pick<IncidentResolutionRecord, "incidentId" | "isCorrect">[],
): { resolvedCount: number; totalCount: number } {
  return {
    resolvedCount: INCIDENT_SCENARIOS.filter((scenario) =>
      resolutions.some((item) => item.incidentId === scenario.id && item.isCorrect),
    ).length,
    totalCount: INCIDENT_SCENARIOS.length,
  };
}

// Lê de novo o que está guardado no navegador (por exemplo, depois de ele ter sido alterado por fora).
export function refreshIncidentResolutions(): void {
  notifyIncidentListeners();
}

function writeIncidentResolutions(resolutions: Record<string, StoredIncidentResolution>): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(INCIDENT_LAB_STORAGE_KEY, JSON.stringify(resolutions));
  }
  notifyIncidentListeners();
}

// The field name stays compatible with existing sync records; the date itself is now the Sao Paulo calendar day.
export interface IncidentStreakRecord {
  currentStreak: number;
  lastDateUtc: string;
}

function dayBefore(date: string): string {
  const day = new Date(`${date}T12:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

// A sequência que termina no último dia resolvido do histórico.
export function getStreakRecord(history: DailyIncidentHistory): IncidentStreakRecord | null {
  const dates = Object.keys(history).sort();
  const lastDateUtc = dates[dates.length - 1];

  if (lastDateUtc === undefined) {
    return null;
  }

  let currentStreak = 1;
  for (let day = dayBefore(lastDateUtc); history[day]; day = dayBefore(day)) {
    currentStreak += 1;
  }

  return { currentStreak, lastDateUtc };
}

// A sequência só vale enquanto o último dia resolvido é hoje ou ontem; depois disso ela terminou.
export function effectiveStreak(record: IncidentStreakRecord | null, now: Date = new Date()): number {
  if (!record) {
    return 0;
  }

  return record.lastDateUtc >= dayBefore(getIncidentDate(now)) ? record.currentStreak : 0;
}

function parseStreakRecord(value: unknown): IncidentStreakRecord | null {
  const record = value as Partial<IncidentStreakRecord> | null;

  if (
    typeof record?.currentStreak === "number" &&
    Number.isInteger(record.currentStreak) &&
    record.currentStreak >= 1 &&
    typeof record.lastDateUtc === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.lastDateUtc) &&
    !Number.isNaN(Date.parse(`${record.lastDateUtc}T00:00:00Z`))
  ) {
    return { currentStreak: record.currentStreak, lastDateUtc: record.lastDateUtc };
  }

  return null;
}

// Os dias que o servidor diz que formam a sequência entram no histórico deste dispositivo: assim dois dispositivos
// somam os dias, em vez de um encurtar o do outro. O chamado de cada dia é o que a data determina.
export function addStreakDaysToHistory(
  history: DailyIncidentHistory,
  record: IncidentStreakRecord,
): { history: DailyIncidentHistory; changed: boolean } {
  const joined = { ...history };
  let changed = false;
  let day = record.lastDateUtc;

  for (let i = 0; i < record.currentStreak; i += 1) {
    if (!joined[day]) {
      joined[day] = getDailyIncidentScenarioForDay(day).id;
      changed = true;
    }

    day = dayBefore(day);
  }

  return { history: joined, changed };
}

// Envia o que este dispositivo tem e traz o que a ponte tem (carga inicial e cada ação). O diagnóstico mais novo
// vence a outra cópia de si mesmo, o que a ponte diz que foi limpo some também daqui e a sequência diária é somada.
export function syncIncidentResolutions(): Promise<void> {
  return scheduleGovernanceSync("incidents", async () => {
    const removed = getPendingRemovals("incidents");
    const loaded = getIncidentResolutions();
    const local: Record<string, StoredIncidentResolution> = {};

    for (const [id, value] of Object.entries(loaded)) {
      if (isUsableResolution(id, value)) {
        local[id] = { ...value, attempts: typeof value.attempts === "number" && value.attempts >= 1 ? Math.floor(value.attempts) : 1 };
      }
    }

    // A history that cannot be read keeps the streak out of the sync; it never blocks the diagnoses.
    let history: DailyIncidentHistory | null = null;
    try {
      history = getDailyIncidentHistory();
    } catch (error) {
      console.error("[devlife] Histórico de resoluções diárias ilegível; a sequência não será sincronizada:", error);
    }

    const streak = history ? getStreakRecord(history) : null;
    const reply = await pushGovernanceRecords(
      "incidents",
      Object.values(local).map(toIncidentRecord),
      removed,
      streak ? { streak } : undefined,
    );
    const remote = incidentResolutionsFromList(reply.records);

    settleRemovals("incidents", removed.map((entry) => entry.id));

    const joined = { ...local };
    for (const resolution of Object.values(remote)) {
      joined[resolution.scenarioId] = newerOf(local[resolution.scenarioId], resolution, (item) => item.resolvedAt);
    }

    const merged = dropClearedRecords(joined, reply.removed, (item) => item.resolvedAt).records;

    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      // What the server says was cleared leaves the stored map; entries this module does not manage are kept as they are.
      const next = { ...loaded };

      for (const id of Object.keys(local)) {
        if (!(id in merged)) {
          delete next[id];
        }
      }

      writeIncidentResolutions({ ...next, ...merged });
    }

    const remoteStreak = parseStreakRecord(reply.payload.streak);

    if (history && remoteStreak) {
      const joinedHistory = addStreakDaysToHistory(history, remoteStreak);

      if (joinedHistory.changed) {
        window.localStorage.setItem(DAILY_INCIDENT_STREAK_KEY, JSON.stringify(joinedHistory.history));
        notifyIncidentListeners();
      }
    }
  });
}

// O que a ponte guarda de uma pessoa: é o que a liderança lê para o colaborador selecionado.
export async function fetchIncidentStateFor(
  userId: string,
): Promise<{ resolutions: IncidentResolutionRecord[]; streak: IncidentStreakRecord | null }> {
  const reply = await pullGovernanceRecords("incidents", userId);

  return {
    resolutions: Object.values(incidentResolutionsFromList(reply.records)).map(toIncidentRecord),
    streak: parseStreakRecord(reply.payload.streak),
  };
}

export async function fetchIncidentResolutionsFor(userId: string): Promise<IncidentResolutionRecord[]> {
  return (await fetchIncidentStateFor(userId)).resolutions;
}
