export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

// The four topics of "Como interpretar uma API", in the order of the cards. `id` is what the page keeps as the selected
// card; everything else is what a card shows.
export type ApiGuideTopicId = "http-methods" | "http-status-codes" | "http-headers" | "rfc-7807";

export interface ApiGuideTopic {
  id: ApiGuideTopicId;
  number: 1 | 2 | 3 | 4;
  title: string;
  summary: string;
}

export const API_GUIDE_TOPICS: readonly ApiGuideTopic[] = [
  { id: "http-methods", number: 1, title: "Verbos HTTP", summary: "O verbo diz o que você quer fazer com o recurso." },
  { id: "http-status-codes", number: 2, title: "Status Codes", summary: "O número da resposta diz se deu certo e de quem é o erro." },
  { id: "http-headers", number: 3, title: "Headers de Produção", summary: "O envelope da chamada: formato, identidade e rastreio." },
  { id: "rfc-7807", number: 4, title: "Padrão RFC 7807", summary: "Todo erro volta num JSON padronizado, nunca em HTML." },
];

export const DEFAULT_API_GUIDE_TOPIC: ApiGuideTopicId = "http-methods";

export function isApiGuideTopicId(value: unknown): value is ApiGuideTopicId {
  return API_GUIDE_TOPICS.some((topic) => topic.id === value);
}

// The card that is selected after a click: an unknown id leaves the page on the first card instead of on no detail.
export function selectApiGuideTopic(id: unknown): ApiGuideTopic {
  return API_GUIDE_TOPICS.find((topic) => topic.id === id) ?? API_GUIDE_TOPICS[0];
}

// 1. HTTP methods ------------------------------------------------------------------------------------------------------

export interface HttpMethodGuide {
  method: HttpMethod;
  // What it does in the system.
  action: string;
  // The "ficha de atendimento" of the counter, to remember it by.
  analogy: string;
  // Repeating the same call leaves the system in the same state as calling it once.
  idempotent: boolean;
  idempotencyNote: string;
  example: string;
}

export const HTTP_METHODS: readonly HttpMethodGuide[] = [
  {
    method: "GET",
    action: "Consulta um recurso sem alterá-lo.",
    analogy: "Pedir para ler a ficha do cliente no balcão: você olha, não escreve nada nela.",
    idempotent: true,
    idempotencyNote: "Pode repetir à vontade; o resultado só muda se outra pessoa alterar o recurso.",
    example: "GET /api/v1/produtos/123 — mostra preço e estoque de uma geladeira no site.",
  },
  {
    method: "POST",
    action: "Envia dados para processamento; costuma criar um recurso novo.",
    analogy: "Entregar uma ficha nova ao atendente: cada entrega abre um atendimento diferente.",
    idempotent: false,
    idempotencyNote: "Repetir pode criar outro recurso. Em pagamento e pedido, proteja com Idempotency-Key.",
    example: "POST /api/v1/pedidos — fecha o carrinho e cria o pedido de um cliente.",
  },
  {
    method: "PUT",
    action: "Substitui o recurso inteiro pelo que foi enviado.",
    analogy: "Trocar a ficha antiga por uma ficha completa nova: o que faltar nela deixa de existir.",
    idempotent: true,
    idempotencyNote: "Enviar a mesma ficha completa duas vezes deixa o cadastro igual.",
    example: "PUT /api/v1/clientes/123 — regrava o cadastro completo do cliente.",
  },
  {
    method: "PATCH",
    action: "Altera só os campos enviados.",
    analogy: "Corrigir apenas uma linha da ficha com a caneta, sem refazer o resto.",
    idempotent: false,
    idempotencyNote: "Não é idempotente por padrão, mas o contrato pode torná-lo repetível: \"telefone = X\" pode ser; \"somar 1 ao saldo\" não.",
    example: "PATCH /api/v1/clientes/123 — atualiza só o telefone de entrega.",
  },
  {
    method: "DELETE",
    action: "Remove (ou desativa) o recurso.",
    analogy: "Pedir para arquivar a ficha: depois do primeiro pedido, ela não está mais lá.",
    idempotent: true,
    idempotencyNote: "O estado final é o mesmo; a segunda chamada pode responder 404 ou 204 conforme o contrato.",
    example: "DELETE /api/v1/carrinhos/456/itens/7 — tira um item do carrinho.",
  },
  {
    method: "OPTIONS",
    action: "Pergunta quais métodos e regras o endereço aceita.",
    analogy: "Perguntar ao balcão quais tipos de ficha ele recebe antes de entregar a sua.",
    idempotent: true,
    idempotencyNote: "Não altera nada. O navegador o usa sozinho (preflight de CORS) antes de chamadas entre domínios.",
    example: "OPTIONS /api/v1/pedidos — o site pergunta se pode enviar um POST com Authorization.",
  },
];

// 2. Status codes ------------------------------------------------------------------------------------------------------

export type HttpStatusFamilyId = "2xx" | "3xx" | "4xx" | "5xx";

export interface HttpStatusCode {
  code: number;
  name: string;
  description: string;
}

export interface HttpStatusFamily {
  id: HttpStatusFamilyId;
  title: string;
  summary: string;
  // Who is to blame, so the reading of a number starts with the right question.
  whoActs: string;
  codes: readonly HttpStatusCode[];
}

export const HTTP_STATUS_FAMILIES: readonly HttpStatusFamily[] = [
  {
    id: "2xx",
    title: "Sucesso",
    summary: "O servidor entendeu e fez o que foi pedido.",
    whoActs: "Ninguém precisa agir.",
    codes: [
      { code: 200, name: "OK", description: "A operação terminou com sucesso, por exemplo, uma consulta." },
      { code: 201, name: "Created", description: "Um recurso foi criado; Location pode indicar seu endereço." },
      { code: 204, name: "No Content", description: "Deu certo e não há corpo para devolver, comum em DELETE." },
    ],
  },
  {
    id: "3xx",
    title: "Redirecionamento",
    summary: "O que você procura está em outro lugar ou não mudou.",
    whoActs: "O cliente segue o Location ou reaproveita o que já tem.",
    codes: [
      { code: 301, name: "Moved Permanently", description: "O endereço mudou para sempre; atualize o seu cadastro dele." },
      { code: 304, name: "Not Modified", description: "O conteúdo guardado no cache ainda vale; nada foi reenviado." },
    ],
  },
  {
    id: "4xx",
    title: "Erro do Cliente",
    summary: "A requisição tem um problema: reenviar igual dá o mesmo erro.",
    whoActs: "Quem chama precisa corrigir a requisição.",
    codes: [
      { code: 400, name: "Bad Request", description: "A requisição é inválida, por exemplo, um CPF incompleto." },
      { code: 401, name: "Unauthorized", description: "Faltam credenciais válidas: o servidor não sabe quem você é." },
      { code: 403, name: "Forbidden", description: "O servidor sabe quem você é, e você não tem permissão para isso." },
      { code: 404, name: "Not Found", description: "O recurso solicitado não foi encontrado." },
      { code: 422, name: "Unprocessable Content", description: "O formato está certo, mas os dados violam uma regra de negócio." },
      { code: 429, name: "Too Many Requests", description: "O limite de chamadas foi atingido; verifique Retry-After." },
    ],
  },
  {
    id: "5xx",
    title: "Erro do Servidor",
    summary: "A requisição estava correta; o serviço é que falhou.",
    whoActs: "A equipe dona do serviço precisa investigar; o cliente pode tentar de novo depois.",
    codes: [
      { code: 500, name: "Internal Server Error", description: "Falha inesperada do código, por exemplo, uma exceção Java sem tratamento." },
      { code: 503, name: "Service Unavailable", description: "O serviço está fora do ar ou sobrecarregado; costuma voltar sozinho." },
    ],
  },
];

export const HTTP_STATUSES: readonly HttpStatusCode[] = HTTP_STATUS_FAMILIES.flatMap((family) => family.codes);

export interface StatusContrast {
  id: string;
  codes: readonly [number, number];
  title: string;
  left: { code: number; label: string; text: string };
  right: { code: number; label: string; text: string };
  tip: string;
}

export const HTTP_STATUS_CONTRASTS: readonly StatusContrast[] = [
  {
    id: "401-vs-403",
    codes: [401, 403],
    title: "401 × 403: identificação × permissão",
    left: { code: 401, label: "Quem é você?", text: "O token não veio, está vencido ou é inválido. Entre de novo e repita." },
    right: { code: 403, label: "Você não pode.", text: "O token é válido, mas o seu perfil não permite. Entrar de novo não resolve." },
    tip: "Um aluno que chama uma rota de administrador recebe 403, e não 401: o sistema o conhece e o recusa.",
  },
  {
    id: "500-vs-503",
    codes: [500, 503],
    title: "500 × 503: bug × serviço fora",
    left: { code: 500, label: "Bug no código Java.", text: "Uma exceção não tratada: abra o log pelo X-Correlation-Id e corrija o código." },
    right: { code: 503, label: "Servidor fora ou sobrecarregado.", text: "Banco fora do ar, deploy em andamento ou fila cheia: o código não precisa mudar." },
    tip: "500 pede correção de código; 503 pede olhar infraestrutura e, no cliente, uma nova tentativa com espera.",
  },
];

// 3. Headers -----------------------------------------------------------------------------------------------------------

export interface HttpHeaderGuide {
  name: string;
  direction: "Requisição" | "Resposta" | "Requisição e resposta";
  description: string;
  // What the API Gateway does with it.
  gateway: string;
  // Always an invented value: never a real token.
  example: string;
}

export const HTTP_HEADERS: readonly HttpHeaderGuide[] = [
  {
    name: "Content-Type",
    direction: "Requisição e resposta",
    description: "Informa o formato do corpo enviado, como application/json ou application/problem+json.",
    gateway: "O serviço ou gateway pode rejeitar com 415 um corpo cujo formato não está no contrato.",
    example: "Content-Type: application/json",
  },
  {
    name: "Authorization",
    direction: "Requisição",
    description: "Leva a credencial de quem chama, no formato Bearer: um token OAuth2 emitido pelo provedor de identidade.",
    gateway: "O componente de autenticação valida assinatura, validade e escopo; credenciais inválidas costumam resultar em 401 e falta de permissão em 403.",
    example: "Authorization: Bearer <token-de-acesso>",
  },
  {
    name: "X-Correlation-Id",
    direction: "Requisição e resposta",
    description: "Identificador que acompanha uma operação entre serviços e facilita encontrar seus registros.",
    gateway: "A borda pode gerar um id quando a chamada não traz e propagá-lo aos serviços, conforme a política da API.",
    example: "X-Correlation-Id: 8f1c2d3e-pedido-123",
  },
  {
    name: "Idempotency-Key",
    direction: "Requisição",
    description: "Chave única de uma operação que muda estado: repetir a chamada com a mesma chave não repete o efeito.",
    gateway: "O serviço pode reservar a chave atomicamente em armazenamento compartilhado e devolver o resultado anterior numa repetição.",
    example: "Idempotency-Key: pedido-123-tentativa-1",
  },
  {
    name: "Accept",
    direction: "Requisição",
    description: "Diz em que formato o cliente quer receber a resposta, e permite pedir uma versão do contrato.",
    gateway: "Negocia um formato disponível; se nenhum for aceitável, o serviço pode responder 406 conforme o contrato.",
    example: "Accept: application/json",
  },
];

// 4. RFC 7807 ----------------------------------------------------------------------------------------------------------

export interface ProblemDetailsField {
  name: string;
  type: string;
  description: string;
  // Only "invalid_params" is not a member the RFC defines: it is the extension this guide recommends for field errors.
  extension?: boolean;
}

export interface ProblemDetailsLine {
  code: string;
  comment?: string;
}

export interface ProblemDetailsGuide {
  contentType: string;
  intro: string;
  fields: readonly ProblemDetailsField[];
  // The JSON of an example, one line at a time, each with the note that explains it (JSON itself has no comments).
  snippet: readonly ProblemDetailsLine[];
  goldenRule: string;
  neverExpose: readonly string[];
}

export const RFC_7807_PROBLEM_DETAILS: ProblemDetailsGuide = {
  contentType: "application/problem+json",
  intro: "A RFC 7807 (atualizada pela RFC 9457) padroniza a representação de problemas HTTP quando adotada. Consumidores podem reconhecer campos comuns sem depender de um formato específico de cada serviço.",
  fields: [
    { name: "type", type: "URI de referência", description: "Identifica o tipo do problema; pode apontar para a documentação dele." },
    { name: "title", type: "texto", description: "Resumo curto e estável do tipo de problema, igual a cada ocorrência." },
    { name: "status", type: "número (opcional)", description: "Se informado, repete no corpo o mesmo código HTTP da resposta." },
    { name: "detail", type: "texto (opcional)", description: "Explica esta ocorrência em linguagem que ajuda a corrigir, sem expor detalhes internos." },
    { name: "instance", type: "URI de referência", description: "Identifica esta ocorrência: o caminho chamado ou um id para achar o log." },
    { name: "invalid_params", type: "lista", description: "Os campos inválidos, cada um com o nome e o motivo.", extension: true },
  ],
  snippet: [
    { code: "{" },
    { code: '  "type": "/problems/cpf-invalido",', comment: "tipo do problema: um endereço estável" },
    { code: '  "title": "Dados do cliente inválidos",', comment: "resumo curto, o mesmo sempre" },
    { code: '  "status": 422,', comment: "repete o código HTTP da resposta" },
    { code: '  "detail": "O CPF informado não passou na validação.",', comment: "o que houve desta vez" },
    { code: '  "instance": "/api/v1/clientes#corr-8f1c2d3e",', comment: "esta ocorrência; liga ao X-Correlation-Id" },
    { code: '  "invalid_params": [', comment: "extensão: um item por campo inválido" },
    { code: '    { "name": "cpf", "reason": "deve ter 11 dígitos" }' },
    { code: "  ]" },
    { code: "}" },
  ],
  goldenRule: "Regra de ouro: envie ao cliente o erro JSON estruturado previsto no contrato. Não exponha HTML de erro do servidor de aplicação nem stack trace; o detalhe técnico fica no log, achado pelo X-Correlation-Id.",
  neverExpose: [
    "Página HTML de erro do servidor de aplicação (Tomcat, Spring Whitelabel).",
    "Stack trace Java, nomes de classes ou números de linha.",
    "SQL, nomes de tabelas ou mensagens do driver do banco.",
    "Caminhos de arquivo, versões de framework ou IPs internos.",
  ],
};

export const API_REVIEW_CHECKS = [
  "Confira se método e endereço combinam: GET consulta, e nomes de recursos claros evitam verbos na rota.",
  "Identifique a versão e verifique se uma mudança quebra clientes que ainda usam o contrato anterior.",
  "Veja se o identificador de correlação é documentado e propagado, sem expor credenciais nos logs.",
  "Compare status e conteúdo do erro com o contrato; use Problem Details quando a política exigir.",
  "Em listas, confira limites, paginação e metadados. Em pagamentos, avalie idempotência e concorrência.",
] as const;

export interface ApiStudyCase {
  level: string;
  title: string;
  context: string;
  method: HttpMethod;
  endpoint: string;
  request: string;
  response: string;
  interpretation: readonly string[];
}

export const API_STUDY_CASES: readonly ApiStudyCase[] = [
  {
    level: "Nível 1 · Básico",
    title: "Cadastro de cliente",
    context: "O aplicativo envia os dados de um novo cliente. O serviço valida o JSON antes de criar o cadastro.",
    method: "POST",
    endpoint: "/api/v1/clientes",
    request: `POST /api/v1/clientes HTTP/1.1
Content-Type: application/json
X-Correlation-Id: exemplo-cliente-123

{
  "nome": "Ana",
  "cpf": "00000000000"
}`,
    response: `HTTP/1.1 201 Created
Content-Type: application/json
Location: /api/v1/clientes/123

{
  "id": "123",
  "nome": "Ana"
}`,
    interpretation: [
      "O método POST envia o cadastro; a rota aponta para a coleção de clientes.",
      "201 indica que o recurso foi criado; Location aponta para o novo endereço. O CPF é ilustrativo.",
      "Um payload inválido pode receber 400 ou 422 conforme o contrato. Nem todo POST cria recurso ou exige 201.",
    ],
  },
  {
    level: "Nível 2 · Intermediário",
    title: "Pedidos paginados e erros padronizados",
    context: "O aplicativo consulta uma página de pedidos. Se o tamanho solicitado for inválido, recebe uma explicação estruturada.",
    method: "GET",
    endpoint: "/api/v1/clientes/123/pedidos?page=0&size=20",
    request: `GET /api/v1/clientes/123/pedidos?page=0&size=20 HTTP/1.1
Accept: application/json
X-Correlation-Id: exemplo-pedidos-123`,
    response: `HTTP/1.1 200 OK
Content-Type: application/json

{ "items": [{ "id": "P-42" }], "page": 0, "size": 20, "totalPages": 3 }

-- Se size for inválido --
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "/problems/paginacao-invalida",
  "title": "Parâmetro inválido",
  "status": 400,
  "detail": "size deve estar entre 1 e 100.",
  "instance": "/api/v1/clientes/123/pedidos"
}`,
    interpretation: [
      "123 é um parâmetro de caminho; page e size são parâmetros de consulta após o sinal ?.",
      "A resposta limita os itens e informa totalPages para que o aplicativo navegue entre páginas.",
      "O erro usa application/problem+json. Os campos são apresentados como uma convenção do exercício; a especificação não obriga todos em todo problema.",
    ],
  },
  {
    level: "Nível 3 · Avançado",
    title: "Pagamento Pix sem cobrança duplicada",
    context: "Uma resposta se perde e o aplicativo repete a mesma solicitação de pagamento. Duas tentativas podem chegar juntas.",
    method: "POST",
    endpoint: "/api/v1/pagamentos/pix",
    request: `POST /api/v1/pagamentos/pix HTTP/1.1
Content-Type: application/json
X-Correlation-Id: exemplo-pix-123
Idempotency-Key: exemplo-pedido-123

{ "pedidoId": "P-123", "valor": "99.90" }`,
    response: `HTTP/1.1 201 Created
Content-Type: application/json
Location: /api/v1/pagamentos/pix/PAG-123

{ "id": "PAG-123", "status": "CRIADO" }`,
    interpretation: [
      "A mesma chave identifica a mesma operação: uma repetição não deve criar outra cobrança.",
      "O servidor precisa reservar a chave de forma atômica no armazenamento compartilhado e persistir o resultado; memória local não basta entre servidores.",
      "O contrato deve definir o comportamento para chamadas simultâneas e para a mesma chave com corpo diferente. Uma repetição pode devolver o resultado anterior.",
    ],
  },
];
