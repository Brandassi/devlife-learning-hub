// Exemplos e regras didáticas devem ser confrontados com as políticas vigentes da empresa.
export const GATEWAY_MODULES = [
  { id: "identity", number: 1, label: "Identidade & Nomenclatura da API" },
  { id: "upstream", number: 2, label: "Roteamento de Cluster & Resiliência" },
  { id: "traffic", number: 3, label: "Consumidores & Limites de Tráfego (Rate Limiting)" },
  { id: "security", number: 4, label: "Autenticação & Escopos de Acesso" },
  { id: "review", number: 5, label: "Ficha Técnica & Laudo de Homologação" },
] as const;

export type GatewayModuleId = typeof GATEWAY_MODULES[number]["id"];

export type GatewayControl = "text" | "textarea" | "select" | "group";
export type GatewayFieldId = "name" | "description" | "scope" | "flow" | "owners" | "visibility";

export interface GatewayField {
  id: GatewayFieldId;
  label: string;
  badge: string;
  control: GatewayControl;
  placeholder: string;
  hint: string;
  options?: readonly string[];
  whatIs: string;
  practice: readonly string[];
  commonMistake: string;
  goldenRule: string;
}

export const GATEWAY_FIELDS: readonly GatewayField[] = [
  {
    id: "name",
    label: "Nome",
    badge: "Obrigatório",
    control: "text",
    placeholder: "ms-checkout-pedidos",
    hint: "Use kebab-case: letras minúsculas, números e hífens.",
    whatIs: "O identificador técnico da API no catálogo. Ele aparece em buscas, logs, métricas e alertas.",
    practice: [
      "ms-checkout-pedidos para a API de pedidos do Checkout.",
      "api-catalogo-produtos para a consulta de produtos.",
      "api-frete-cotacoes para a cotação de frete.",
    ],
    commonMistake: "Nomes como Teste, api1, CheckoutNovoFinal ou com espaços, acentos e maiúsculas, que dificultam a busca e a sustentação.",
    goldenRule: "Escolha um nome estável e descritivo: renomear depois pode quebrar painéis, alertas e consumidores. Não inclua versão, ambiente ou dados sensíveis no nome.",
  },
  {
    id: "description",
    label: "Descrição",
    badge: "Recomendado",
    control: "textarea",
    placeholder: "Consulta e criação de pedidos do Checkout para app, site e lojas.",
    hint: "Explique o propósito para quem vai encontrar a API no catálogo.",
    whatIs: "Um texto curto que diz para que a API serve e quem deve usá-la. É a primeira informação lida por outra equipe.",
    practice: [
      "Informe a capacidade de negócio: “Consulta preços por SKU e canal”.",
      "Cite os canais atendidos: app, site, loja.",
      "Indique limitações relevantes, como “não retorna estoque”.",
    ],
    commonMistake: "Deixar “API do time”, repetir apenas o nome ou colar detalhes internos, credenciais, URLs privadas ou dados de clientes.",
    goldenRule: "Escreva para quem não conhece a sua equipe e não inclua segredos nem dados pessoais. Uma boa descrição reduz dúvidas e chamados.",
  },
  {
    id: "scope",
    label: "Escopo",
    badge: "Interno / Externo",
    control: "select",
    placeholder: "Interno",
    hint: "Define quem poderá consumir a API.",
    options: ["Interno", "Externo"],
    whatIs: "Interno é consumido por sistemas e equipes da própria empresa. Externo é aberto a parceiros ou a clientes fora da empresa e exige controles mais rígidos.",
    practice: [
      "Interno: Checkout chamando uma API de Pagamentos da empresa.",
      "Externo: uma API oferecida a um marketplace parceiro.",
      "Na dúvida sobre exposição, escolha o menor alcance e confirme com a Governança.",
    ],
    commonMistake: "Marcar Externo por conveniência, ou Interno quando um parceiro já a consome, deixando a política de segurança incompatível com o uso real.",
    goldenRule: "Escopo orienta autenticação, limites e auditoria. Princípio do menor privilégio: exponha apenas o necessário e revise ao mudar o público.",
  },
  {
    id: "flow",
    label: "Fluxo",
    badge: "Proxy / Orquestração",
    control: "select",
    placeholder: "Proxy",
    hint: "Escolha como a API atende a chamada.",
    options: ["Proxy", "Orquestração"],
    whatIs: "Proxy repassa a chamada a um serviço de destino, aplicando regras como segurança e limites. Orquestração combina chamadas a vários serviços para devolver uma resposta única.",
    practice: [
      "Proxy: expor uma consulta de produtos que existe em um único serviço.",
      "Orquestração: montar uma resposta de carrinho juntando preço, estoque e frete.",
      "Prefira Proxy quando não houver composição de dados.",
    ],
    commonMistake: "Escolher Orquestração para esconder regras de negócio no gateway ou usar Proxy quando a resposta depende de várias fontes e falhas parciais.",
    goldenRule: "Mantenha regras de negócio nos serviços. Na orquestração, defina timeout e tratamento de falha parcial para uma dependência lenta não derrubar todo o fluxo.",
  },
  {
    id: "owners",
    label: "Responsáveis",
    badge: "Group + Grupo de Squad",
    control: "group",
    placeholder: "Group: Pagamentos · Squad: squad-checkout",
    hint: "Indique o domínio e o grupo que sustenta a API.",
    options: ["Group: Pagamentos", "Squad: squad-checkout"],
    whatIs: "Quem responde pela API: o Group indica o domínio e o grupo de Squad identifica o time que atende dúvidas, incidentes e mudanças.",
    practice: [
      "Group: Pagamentos e Squad: squad-checkout para uma API de cobrança do Checkout.",
      "Use grupos mantidos pela empresa, não pessoas individuais.",
      "Confirme que o grupo recebe alertas e pode aprovar mudanças.",
    ],
    commonMistake: "Registrar uma pessoa, um grupo extinto ou um time que não conhece a API, deixando incidentes sem dono.",
    goldenRule: "Toda API precisa de dono acionável. Revise os responsáveis quando houver mudança de time e use grupos para não depender de uma pessoa.",
  },
  {
    id: "visibility",
    label: "Visibilidade",
    badge: "Catálogo interno",
    control: "select",
    placeholder: "Visível no catálogo interno",
    hint: "Defina quem encontra a API para consulta.",
    options: ["Visível no catálogo interno", "Restrita aos responsáveis"],
    whatIs: "Controla se outras equipes encontram a API no catálogo interno e conseguem ler sua documentação e solicitar acesso.",
    practice: [
      "Visível: APIs reutilizáveis, para evitar duplicidade.",
      "Restrita: APIs em construção ou com contrato ainda instável.",
      "Visibilidade não concede acesso; a credencial continua sendo necessária.",
    ],
    commonMistake: "Achar que ocultar a API a protege, ou publicá-la cedo demais com contrato incompleto e atrair consumidores antes da hora.",
    goldenRule: "Visibilidade é descoberta, não segurança. Proteja com autenticação e autorização, e publique quando o contrato estiver documentado.",
  },
];

// Sandbox de cadastro: regras didáticas de governança aplicadas em tempo real ----------------------

export const NAME_DOMAIN_PREFIXES = ["cb-", "core-", "logistica-", "vendas-"] as const;
export const NAME_MIN_LENGTH = 8;
export const DESCRIPTION_MIN_LENGTH = 25;
export const GATEWAY_GROUPS = ["Pagamentos", "Logística", "Vendas", "Plataforma Core"] as const;
export const GATEWAY_SQUADS = ["squad-checkout", "squad-frete", "squad-catalogo", "squad-governanca-apis"] as const;
export const GATEWAY_VISIBILITIES = ["Catálogo interno", "Restrita aos responsáveis", "Pública"] as const;

export const UPSTREAM_TIMEOUT_RECOMMENDED_MS = 3000;
export const UPSTREAM_TIMEOUT_MAX_MS = 5000;
export const UPSTREAM_MAX_RETRIES = 2;
export const UPSTREAM_URL_PATTERN = /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.svc\.cluster\.local(:\d{1,5})?(\/\S*)?$/;
export const RATE_LIMIT_RECOMMENDED_MAX_RPM = 10000;
export const GATEWAY_CONSUMER_APPS = ["app-casas-bahia", "pdv-lojas", "checkout-web", "app-marketplace", "portal-parceiros"] as const;
export const GATEWAY_CREDENTIAL_TYPES = ["OAuth2 Bearer", "mTLS", "API Key"] as const;
export const GATEWAY_SCOPE_SUGGESTIONS = ["read:pedidos", "write:pedidos", "read:produtos", "read:frete", "write:frete"] as const;
export const SCOPE_PATTERN = /^[a-z]+:[a-z0-9]+(-[a-z0-9]+)*$/;

export type GatewayCredentialType = "OAuth2 Bearer" | "mTLS" | "API Key" | "";

// Etapa 1: dados gerais, também usados pelas solicitações de aprovação.
export interface GatewayGeneralInfo {
  name: string;
  description: string;
  scope: string;
  flow: string;
  group: string;
  squad: string;
  visibility: string;
}

export interface GatewayDraft extends GatewayGeneralInfo {
  // Etapa 2: Upstream
  upstreamUrl: string;
  timeoutMs: number;
  retryAttempts: number;
  healthcheckPath: string;
  // Etapa 3: App (consumidores)
  consumerApps: string[];
  rateLimitRpm: number;
  // Etapa 4: Credential
  credentialType: GatewayCredentialType;
  scopes: string[];
}

export const EMPTY_GATEWAY_DRAFT: GatewayDraft = {
  name: "", description: "", scope: "", flow: "", group: "", squad: "", visibility: "",
  upstreamUrl: "", timeoutMs: UPSTREAM_TIMEOUT_RECOMMENDED_MS, retryAttempts: 1, healthcheckPath: "",
  consumerApps: [], rateLimitRpm: 0,
  credentialType: "", scopes: [],
};

export type GatewayFieldStatus = "empty" | "ok" | "warning" | "error";

export interface GatewayFieldResult {
  status: GatewayFieldStatus;
  messages: string[];
}

export type GatewayStepKey = 1 | 2 | 3 | 4;

export interface GatewayStepEvaluation extends GatewayFieldResult {
  weight: number;
  score: number;
}

export interface GatewayEvaluation {
  fields: Record<GatewayFieldId, GatewayFieldResult>;
  steps: Record<GatewayStepKey, GatewayStepEvaluation>;
  compliantCount: number;
  percent: number;
}

// Peso de cada etapa na conformidade global (soma 100).
export const GATEWAY_STEP_WEIGHTS: Record<GatewayStepKey, number> = { 1: 35, 2: 25, 3: 20, 4: 20 };

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function validateGatewayName(name: string): GatewayFieldResult {
  if (name === "") {
    return { status: "empty", messages: ["Informe o nome da API em kebab-case, com prefixo de domínio."] };
  }
  const messages: string[] = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    messages.push("Use kebab-case: apenas letras minúsculas sem acento, números e hífens, sem espaços nem hífen no início ou no fim.");
  }
  if (name.length < NAME_MIN_LENGTH) {
    messages.push(`Use pelo menos ${NAME_MIN_LENGTH} caracteres para o nome ser descritivo.`);
  }
  const prefix = NAME_DOMAIN_PREFIXES.find((item) => name.startsWith(item) && name.length > item.length);
  if (!prefix) {
    messages.push(`Comece com um prefixo de domínio seguido do nome: ${NAME_DOMAIN_PREFIXES.join(", ")}.`);
  }
  return messages.length === 0 ? { status: "ok", messages: ["Nome no padrão."] } : { status: "error", messages };
}

export function validateGatewayDescription(description: string): GatewayFieldResult {
  const text = description.trim();
  if (text === "") {
    return { status: "empty", messages: ["Descreva a finalidade da API e cite a Squad ou Tribo mantenedora."] };
  }
  const messages: string[] = [];
  if (text.length < DESCRIPTION_MIN_LENGTH) {
    messages.push(`Use pelo menos ${DESCRIPTION_MIN_LENGTH} caracteres para explicar a finalidade da API.`);
  }
  if (!/\b(squad|tribo)\b/.test(normalize(text))) {
    messages.push("Cite a Squad ou a Tribo mantenedora, para que outras equipes saibam a quem recorrer.");
  }
  return messages.length === 0 ? { status: "ok", messages: ["Descrição no padrão."] } : { status: "warning", messages };
}

export function validateGatewayScope(scope: string, visibility: string): GatewayFieldResult {
  if (scope === "") {
    return { status: "empty", messages: ["Escolha o escopo: Interno ou Externo."] };
  }
  if (scope === "Externo") {
    return {
      status: "warning",
      messages: ["Escopo Externo expõe a API a parceiros ou clientes: exige revisão de segurança, autenticação forte e limites de uso."],
    };
  }
  if (visibility === "Pública") {
    return { status: "warning", messages: ["Escopo Interno é incompatível com visibilidade Pública: revise uma das duas opções."] };
  }
  return { status: "ok", messages: ["Escopo Interno: o menor alcance necessário."] };
}

export function validateGatewayVisibility(visibility: string, scope: string): GatewayFieldResult {
  if (visibility === "") {
    return { status: "empty", messages: ["Escolha quem poderá encontrar a API no catálogo."] };
  }
  if (visibility === "Pública") {
    return {
      status: "warning",
      messages: [
        "Visibilidade Pública divulga a API fora do catálogo interno: confirme o contrato, a autenticação e a aprovação de segurança.",
        ...(scope === "Interno" ? ["Escopo Interno e visibilidade Pública são incompatíveis."] : []),
      ],
    };
  }
  return { status: "ok", messages: ["Visibilidade sem exposição pública."] };
}

type UpstreamInput = Pick<GatewayDraft, "upstreamUrl" | "timeoutMs" | "retryAttempts" | "healthcheckPath">;

export function validateGatewayUpstream(input: UpstreamInput): GatewayFieldResult {
  const url = input.upstreamUrl.trim();
  if (url === "") {
    return { status: "empty", messages: ["Informe a URL interna do serviço, terminada em .svc.cluster.local."] };
  }
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!UPSTREAM_URL_PATTERN.test(url)) {
    errors.push("A URL do upstream deve ser um endereço de cluster interno (http://servico.namespace.svc.cluster.local:porta).");
  }
  if (!Number.isFinite(input.timeoutMs) || input.timeoutMs <= 0) {
    errors.push("Informe um timeout maior que 0 ms.");
  } else if (input.timeoutMs > UPSTREAM_TIMEOUT_MAX_MS) {
    errors.push(`Timeout de ${input.timeoutMs} ms bloqueado: o máximo permitido é ${UPSTREAM_TIMEOUT_MAX_MS} ms.`);
  } else if (input.timeoutMs > UPSTREAM_TIMEOUT_RECOMMENDED_MS) {
    warnings.push(`Timeout acima do recomendado (${UPSTREAM_TIMEOUT_RECOMMENDED_MS} ms): chamadas lentas seguram conexões por mais tempo.`);
  }
  if (!Number.isInteger(input.retryAttempts) || input.retryAttempts < 0) {
    errors.push("Informe um número de tentativas de retry igual ou maior que 0.");
  } else if (input.retryAttempts > UPSTREAM_MAX_RETRIES) {
    errors.push(`Retry bloqueado: use no máximo ${UPSTREAM_MAX_RETRIES} tentativas para não amplificar a carga em uma falha.`);
  }
  const healthcheck = input.healthcheckPath.trim();
  if (healthcheck === "") {
    warnings.push("Informe o caminho de healthcheck (ex.: /actuator/health) para o Gateway detectar instâncias doentes.");
  } else if (!/^\/\S*$/.test(healthcheck)) {
    errors.push("O caminho de healthcheck deve começar com / e não conter espaços.");
  }
  if (errors.length > 0) {
    return { status: "error", messages: errors };
  }
  return warnings.length > 0
    ? { status: "warning", messages: warnings }
    : { status: "ok", messages: ["Upstream interno com timeout, retry e healthcheck no padrão."] };
}

export function validateGatewayApp(consumerApps: readonly string[], rateLimitRpm: number): GatewayFieldResult {
  const hasRate = Number.isFinite(rateLimitRpm) && rateLimitRpm > 0;
  if (consumerApps.length === 0 && !hasRate) {
    return { status: "empty", messages: ["Selecione as aplicações consumidoras e defina a cota em requisições por minuto."] };
  }
  const errors: string[] = [];
  if (consumerApps.length === 0) {
    errors.push("Selecione pelo menos uma aplicação consumidora.");
  }
  if (!hasRate) {
    errors.push("Defina uma cota (rate limit) maior que 0 requisições por minuto.");
  } else if (!Number.isInteger(rateLimitRpm)) {
    errors.push("A cota deve ser um número inteiro de requisições por minuto.");
  }
  if (errors.length > 0) {
    return { status: "error", messages: errors };
  }
  if (rateLimitRpm > RATE_LIMIT_RECOMMENDED_MAX_RPM) {
    return { status: "warning", messages: [`Cota acima de ${RATE_LIMIT_RECOMMENDED_MAX_RPM} RPM: confirme a capacidade do upstream antes de publicar.`] };
  }
  return { status: "ok", messages: [`${consumerApps.length} aplicação(ões) com cota de ${rateLimitRpm} RPM.`] };
}

export function validateGatewayCredential(credentialType: GatewayCredentialType, scopes: readonly string[]): GatewayFieldResult {
  if (credentialType === "" && scopes.length === 0) {
    return { status: "empty", messages: ["Reprovada: toda API exige credencial. Escolha OAuth2 Bearer ou mTLS e defina os escopos."] };
  }
  const errors: string[] = [];
  if (credentialType === "") {
    errors.push("Reprovada: toda API exige uma credencial para o consumidor.");
  } else if (credentialType === "API Key") {
    errors.push("API Key é insegura para o Gateway corporativo (segredo estático, sem expiração): use OAuth2 Bearer ou mTLS.");
  }
  if (scopes.length === 0) {
    errors.push("Defina pelo menos um escopo no padrão acao:recurso (ex.: read:pedidos).");
  }
  const invalid = scopes.filter((scope) => !SCOPE_PATTERN.test(scope));
  if (invalid.length > 0) {
    errors.push(`Escopo fora do padrão acao:recurso em letras minúsculas: ${invalid.join(", ")}.`);
  }
  return errors.length > 0
    ? { status: "error", messages: errors }
    : { status: "ok", messages: [`${credentialType} com ${scopes.length} escopo(s) de menor privilégio.`] };
}

function aggregateStatus(results: readonly GatewayFieldResult[]): GatewayFieldStatus {
  if (results.some((result) => result.status === "error")) {
    return "error";
  }
  if (results.some((result) => result.status === "warning")) {
    return "warning";
  }
  return results.some((result) => result.status === "empty") ? "empty" : "ok";
}

export function evaluateGatewayInfo(draft: GatewayGeneralInfo): Pick<GatewayEvaluation, "fields" | "compliantCount"> {
  const flow: GatewayFieldResult = draft.flow === ""
    ? { status: "empty", messages: ["Escolha Proxy ou Orquestração."] }
    : { status: "ok", messages: [draft.flow === "Proxy" ? "Fluxo Proxy: repasse a um único serviço." : "Fluxo Orquestração: defina timeout e falha parcial."] };
  const owners: GatewayFieldResult = draft.group === "" || draft.squad === ""
    ? { status: "empty", messages: ["Informe o Group e o grupo de Squad responsáveis."] }
    : { status: "ok", messages: ["Responsáveis acionáveis informados."] };

  const fields: Record<GatewayFieldId, GatewayFieldResult> = {
    name: validateGatewayName(draft.name),
    description: validateGatewayDescription(draft.description),
    scope: validateGatewayScope(draft.scope, draft.visibility),
    flow,
    owners,
    visibility: validateGatewayVisibility(draft.visibility, draft.scope),
  };
  const compliantCount = Object.values(fields).filter((field) => field.status === "ok").length;

  return { fields, compliantCount };
}

export const GATEWAY_STATUS_LABELS: Record<GatewayFieldStatus, string> = {
  empty: "Pendente", ok: "Conforme", warning: "Atenção", error: "Corrigir",
};

// Conformidade global: média ponderada das quatro etapas de dados. Etapa sem preenchimento vale 0;
// nas etapas 2 a 4, um alerta vale metade e um erro não pontua.
export function evaluateGatewayDraft(draft: GatewayDraft): GatewayEvaluation {
  const { fields, compliantCount } = evaluateGatewayInfo(draft);
  const generalResults = Object.values(fields);

  const results: Record<GatewayStepKey, GatewayFieldResult> = {
    1: { status: aggregateStatus(generalResults), messages: generalResults.flatMap((field) => field.status === "ok" ? [] : field.messages) },
    2: validateGatewayUpstream(draft),
    3: validateGatewayApp(draft.consumerApps, draft.rateLimitRpm),
    4: validateGatewayCredential(draft.credentialType, draft.scopes),
  };
  const partial = (status: GatewayFieldStatus) => (status === "ok" ? 1 : status === "warning" ? 0.5 : 0);
  const scores: Record<GatewayStepKey, number> = {
    1: compliantCount / GATEWAY_FIELDS.length,
    2: partial(results[2].status),
    3: partial(results[3].status),
    4: partial(results[4].status),
  };

  const keys: GatewayStepKey[] = [1, 2, 3, 4];
  const steps = Object.fromEntries(
    keys.map((key) => [key, { ...results[key], weight: GATEWAY_STEP_WEIGHTS[key], score: scores[key] }]),
  ) as Record<GatewayStepKey, GatewayStepEvaluation>;
  const percent = Math.round(keys.reduce((total, key) => total + GATEWAY_STEP_WEIGHTS[key] * scores[key], 0));

  return { fields, steps, compliantCount, percent };
}

export function gatewayReviewStatus(evaluation: GatewayEvaluation): GatewayFieldStatus {
  const statuses = Object.values(evaluation.steps).map((step) => step.status);
  if (statuses.every((status) => status === "ok")) {
    return "ok";
  }
  return statuses.some((status) => status === "warning" || status === "error") ? "warning" : "empty";
}

const NOT_FILLED = "(não informado)";

export function buildGatewayTechSheet(draft: GatewayDraft): string {
  const evaluation = evaluateGatewayDraft(draft);
  const value = (text: string) => (text.trim() === "" ? NOT_FILLED : text.trim());
  const list = (items: readonly string[]) => (items.length === 0 ? NOT_FILLED : items.join(", "));
  const seal = (key: GatewayStepKey) => GATEWAY_STATUS_LABELS[evaluation.steps[key].status];

  return [
    "FICHA TÉCNICA DA API: Estúdio de Configuração de Gateway DevLife",
    `Conformidade global: ${evaluation.percent}%`,
    "",
    `[1. ${GATEWAY_MODULES[0].label}] ${seal(1)}`,
    `Nome: ${value(draft.name)}`,
    `Descrição: ${value(draft.description)}`,
    `Escopo: ${value(draft.scope)}`,
    `Fluxo: ${value(draft.flow)}`,
    `Group: ${value(draft.group)}`,
    `Squad: ${value(draft.squad)}`,
    `Visibilidade: ${value(draft.visibility)}`,
    "",
    `[2. ${GATEWAY_MODULES[1].label}] ${seal(2)}`,
    `URL: ${value(draft.upstreamUrl)}`,
    `Timeout: ${draft.timeoutMs} ms`,
    `Retry: ${draft.retryAttempts} tentativa(s)`,
    `Healthcheck: ${value(draft.healthcheckPath)}`,
    "",
    `[3. ${GATEWAY_MODULES[2].label}] ${seal(3)}`,
    `Aplicações consumidoras: ${list(draft.consumerApps)}`,
    `Cota: ${draft.rateLimitRpm > 0 ? `${draft.rateLimitRpm} RPM` : NOT_FILLED}`,
    "",
    `[4. ${GATEWAY_MODULES[3].label}] ${seal(4)}`,
    `Tipo: ${value(draft.credentialType)}`,
    `Escopos: ${list(draft.scopes)}`,
  ].join("\n");
}

// Resumo explicativo das cinco etapas (Modo Consulta) -----------------------------------------------

export interface GatewayStepGuide {
  stepId: 1 | 2 | 3 | 4 | 5;
  title: string;
  intro: string;
  topics: readonly { title: string; text: string }[];
  example: string;
  commonMistake: string;
  goldenRule: string;
}

export const GATEWAY_STEP_GUIDES: readonly GatewayStepGuide[] = [
  {
    stepId: 1,
    title: "Identidade e nomenclatura: a API no catálogo",
    intro: "A primeira etapa registra quem a API é, para que serve e quem responde por ela. Esses dados alimentam busca, alertas e a decisão de aprovação da Governança.",
    topics: [
      { title: "Nome em kebab-case com prefixo de domínio", text: "Use letras minúsculas, números e hífens, com um prefixo como cb-, core-, logistica- ou vendas-. Exemplo: cb-checkout-pedidos." },
      { title: "Descrição que cita a Squad", text: "Explique a finalidade e cite a Squad ou a Tribo mantenedora, para que outra equipe saiba a quem recorrer." },
      { title: "Escopo e visibilidade coerentes", text: "Escopo Interno com visibilidade no catálogo interno é o caminho seguro. Externo ou Pública exigem revisão de segurança." },
      { title: "Responsáveis acionáveis", text: "Informe o Group e o grupo de Squad, nunca uma pessoa, para que alertas e incidentes tenham dono." },
    ],
    example: `name: cb-checkout-pedidos
description: Consulta e criação de pedidos mantida pela Squad Checkout.
scope: Interno
flow: Proxy
group: Pagamentos
squad: squad-checkout
visibility: Catálogo interno`,
    commonMistake: "Nomes como api1 ou CheckoutNovoFinal, descrições genéricas e responsáveis que não existem mais.",
    goldenRule: "Escolha um nome estável, descreva para quem não conhece a sua equipe e exponha o menor alcance necessário.",
  },
  {
    stepId: 2,
    title: "Roteamento e resiliência: para onde o Gateway envia a chamada",
    intro: "O upstream é o serviço de destino que realmente atende a requisição. Nesta etapa se informa onde ele está e como o Gateway deve se comportar quando ele demora ou falha.",
    topics: [
      { title: "URL de cluster interno (Kubernetes/Cloud)", text: "Serviços em Kubernetes costumam ser acessados por um nome interno de cluster, como http://ms-checkout-pedidos.checkout.svc.cluster.local:8080. Esse endereço só existe dentro da rede da empresa e não deve ser exposto a clientes." },
      { title: "Timeout (exemplo: 3000 ms)", text: "O timeout limita o tempo de espera por uma resposta. Com 3000 ms, uma chamada lenta é interrompida em 3 segundos, em vez de prender threads e derrubar o carrinho em cascata. Ajuste o valor ao tempo real do serviço." },
      { title: "Política de retry", text: "Retry repete a chamada após uma falha transitória. Use poucas tentativas (por exemplo, 2), com espera crescente, e somente em operações seguras para repetir, como GET ou POST com Idempotency-Key." },
      { title: "Proteção contra sobrecarga", text: "Combine timeout e retry com Circuit Breaker: se o serviço falha repetidamente, o Gateway pausa as chamadas e devolve uma resposta controlada." },
    ],
    example: `upstream:
  url: http://ms-checkout-pedidos.checkout.svc.cluster.local:8080
  timeout_ms: 3000
  retry:
    attempts: 2
    backoff: exponential
    only_idempotent: true`,
    commonMistake: "Apontar para o endereço de uma máquina específica, usar timeout enorme ou repetir pagamentos sem chave de idempotência, o que pode gerar cobranças duplicadas.",
    goldenRule: "Todo upstream precisa de timeout curto, retry limitado e restrito a operações idempotentes. Teste o comportamento com o serviço lento antes de publicar.",
  },
  {
    stepId: 3,
    title: "Tráfego: quem consome a API e em que volume",
    intro: "Esta etapa vincula a API às aplicações consumidoras e define a cota de uso. Assim o Gateway protege o upstream e a Governança sabe quem depende do serviço.",
    topics: [
      { title: "Aplicações consumidoras explícitas", text: "Selecione apenas as aplicações que realmente chamam a API, como app-casas-bahia, pdv-lojas ou checkout-web. Cada consumidor passa a ser auditável." },
      { title: "Rate limit em requisições por minuto (RPM)", text: "A cota limita o volume por consumidor e evita que um cliente com erro derrube o serviço para todos. Ex.: 300 RPM." },
      { title: "Dimensione pelo pico real", text: "Use o histórico de tráfego, inclusive campanhas como a Black Friday, e confirme a capacidade do upstream antes de elevar a cota." },
    ],
    example: `consumers:
  - app-casas-bahia
  - pdv-lojas
  - checkout-web
rate_limit:
  requests_per_minute: 300`,
    commonMistake: "Liberar a API para todos os consumidores ou deixar a cota ilimitada, sem saber quem depende do serviço nem quanto ele aguenta.",
    goldenRule: "Todo consumidor é nomeado e tem cota. Comece com um limite conservador e aumente com base em métricas.",
  },
  {
    stepId: 4,
    title: "Autenticação: como o consumidor prova quem é",
    intro: "A credencial identifica quem chama a API e permite aplicar limites e auditoria. A escolha do mecanismo depende do risco e de quem consome o serviço.",
    topics: [
      { title: "Client ID e Client Secret", text: "O Client ID identifica a aplicação consumidora, como o app ou o PDV. O Client Secret é a senha da aplicação e deve ser guardado em um cofre de segredos, nunca em código, repositório, logs ou chat." },
      { title: "OAuth2 e Bearer Token", text: "A aplicação usa seu Client ID e Secret para obter um token de acesso temporário e o envia em Authorization: Bearer <token>. Como o token expira, um vazamento tem alcance limitado." },
      { title: "mTLS (TLS mútuo)", text: "No mTLS, cliente e servidor apresentam certificados e se autenticam mutuamente. É comum entre sistemas e parceiros de maior risco, como pagamentos, e exige gestão e renovação de certificados." },
      { title: "Escopos e rotação", text: "Conceda somente os escopos necessários e defina rotação periódica. Revogue credenciais ao encerrar uma integração ou quando houver suspeita de vazamento." },
    ],
    example: `POST /oauth2/token
grant_type=client_credentials
client_id=<id-da-aplicacao>
client_secret=<segredo-no-cofre>

Authorization: Bearer <access_token>`,
    commonMistake: "Compartilhar uma única credencial entre várias aplicações, versionar o secret no código ou conceder acesso amplo para evitar novos pedidos de permissão.",
    goldenRule: "Uma credencial por consumidor, com menor privilégio, segredo em cofre, expiração e rotação. Nunca registre tokens ou secrets em logs.",
  },
  {
    stepId: 5,
    title: "Laudo: revisão final antes de publicar",
    intro: "A última etapa reúne tudo o que foi preenchido em uma ficha técnica. É o momento de conferir cada selo de conformidade antes de enviar a API para aprovação.",
    topics: [
      { title: "Resumo executivo", text: "Mostra nome, responsáveis, upstream, consumidores e credencial em um só lugar, para uma leitura rápida pelo aprovador." },
      { title: "Selos por etapa", text: "Cada etapa recebe um selo: Conforme, Atenção, Corrigir ou Pendente. Só publique com todos os selos Conforme." },
      { title: "Ficha técnica de registro", text: "A ficha copiada serve como evidência no pedido de aprovação e como documentação inicial da API. Ela não contém segredos." },
    ],
    example: `FICHA TÉCNICA DA API
Conformidade global: 100%
[1. Identidade & Nomenclatura da API] Conforme
[2. Roteamento de Cluster & Resiliência] Conforme
[3. Consumidores & Limites de Tráfego (Rate Limiting)] Conforme
[4. Autenticação & Escopos de Acesso] Conforme`,
    commonMistake: "Publicar com selos em Atenção ou Pendente achando que o aprovador corrigirá, o que gera devolução e atrasa a entrega.",
    goldenRule: "Revise a ficha como se fosse outra equipe: se algum dado não fizer sentido sozinho, ajuste antes de enviar.",
  },
];
