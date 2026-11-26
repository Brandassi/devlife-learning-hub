// Guia visual da tela "Dashboard > Apis > Criar (Etapa 1: General Info)" do Gateway.
// Os valores são exemplos didáticos: nomes de grupos, opções e textos ilustram o raciocínio de governança
// e devem ser confrontados com a ferramenta e as políticas vigentes da empresa.

export const GATEWAY_BREADCRUMBS = ["Dashboard", "Apis", "Criar"] as const;

export const GATEWAY_STEPS = [
  { id: 1, label: "General Info" },
  { id: 2, label: "Upstream" },
  { id: 3, label: "App" },
  { id: 4, label: "Credential" },
  { id: 5, label: "Result" },
] as const;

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

export interface GatewayDraft {
  name: string;
  description: string;
  scope: string;
  flow: string;
  group: string;
  squad: string;
  visibility: string;
}

export const EMPTY_GATEWAY_DRAFT: GatewayDraft = {
  name: "", description: "", scope: "", flow: "", group: "", squad: "", visibility: "",
};

export type GatewayFieldStatus = "empty" | "ok" | "warning" | "error";

export interface GatewayFieldResult {
  status: GatewayFieldStatus;
  messages: string[];
}

export interface GatewayEvaluation {
  fields: Record<GatewayFieldId, GatewayFieldResult>;
  compliantCount: number;
  percent: number;
}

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

export function evaluateGatewayDraft(draft: GatewayDraft): GatewayEvaluation {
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

  return { fields, compliantCount, percent: Math.round((compliantCount / GATEWAY_FIELDS.length) * 100) };
}

// Prévia explicativa das etapas 2 e 4 ---------------------------------------------------------------

export interface GatewayStepGuide {
  stepId: 2 | 4;
  title: string;
  intro: string;
  topics: readonly { title: string; text: string }[];
  example: string;
  commonMistake: string;
  goldenRule: string;
}

export const GATEWAY_STEP_GUIDES: readonly GatewayStepGuide[] = [
  {
    stepId: 2,
    title: "Upstream: para onde o Gateway envia a chamada",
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
    stepId: 4,
    title: "Credential: como o consumidor prova quem é",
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
];
