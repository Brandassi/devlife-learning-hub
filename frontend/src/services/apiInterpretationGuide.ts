export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export const HTTP_METHODS: readonly { method: HttpMethod; description: string; example: string }[] = [
  { method: "GET", description: "Consulta informações sem pedir uma alteração no recurso.", example: "GET /api/v1/produtos/123 — consulta um produto." },
  { method: "POST", description: "Envia dados para processamento; pode criar um recurso.", example: "POST /api/v1/pedidos — cria um pedido." },
  { method: "PUT", description: "Substitui a representação de um recurso no endereço indicado.", example: "PUT /api/v1/clientes/123 — atualiza o cadastro completo." },
  { method: "PATCH", description: "Aplica uma alteração parcial a um recurso.", example: "PATCH /api/v1/clientes/123 — atualiza apenas o telefone." },
  { method: "DELETE", description: "Solicita a remoção de um recurso; a implementação pode desativá-lo.", example: "DELETE /api/v1/carrinhos/123 — remove um carrinho." },
];

export const HTTP_STATUSES: readonly { code: number; name: string; description: string }[] = [
  { code: 200, name: "OK", description: "A operação terminou com sucesso, por exemplo, uma consulta." },
  { code: 201, name: "Created", description: "Um recurso foi criado; Location pode indicar seu endereço." },
  { code: 400, name: "Bad Request", description: "A requisição é inválida, por exemplo, um CPF incompleto." },
  { code: 401, name: "Unauthorized", description: "Faltam credenciais válidas para autenticar o cliente." },
  { code: 403, name: "Forbidden", description: "O acesso foi recusado, mesmo com a identidade conhecida." },
  { code: 404, name: "Not Found", description: "O recurso solicitado não foi encontrado." },
  { code: 422, name: "Unprocessable Content", description: "Os dados têm formato compreensível, mas não atendem às regras de negócio." },
  { code: 429, name: "Too Many Requests", description: "O limite de chamadas foi atingido; verifique Retry-After." },
  { code: 500, name: "Internal Server Error", description: "O serviço encontrou uma falha inesperada." },
  { code: 503, name: "Service Unavailable", description: "O serviço está temporariamente indisponível." },
];

export const HTTP_HEADERS = [
  { name: "X-Correlation-Id", description: "Identificador que acompanha uma operação entre serviços e facilita encontrar seus registros." },
  { name: "Authorization", description: "Leva credenciais, por exemplo Bearer <token>. Nunca compartilhe tokens reais em exemplos ou logs." },
  { name: "Content-Type", description: "Informa o formato do corpo enviado, como application/json ou application/problem+json." },
] as const;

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
