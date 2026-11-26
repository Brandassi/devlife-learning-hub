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
}

export const INCIDENT_LAB_STORAGE_KEY = "devlife.incident_lab.v1";

const option = (
  id: string,
  text: string,
  isRootCause: boolean,
  explanation: string,
): IncidentOption => ({ id, text, isRootCause, explanation });

function aiPrompt(ticketNumber: string, context: string, logs: string): string {
  return `Atue como uma pessoa mentora de engenharia de software. Estou aprendendo Java e governança de APIs no contexto de um e-commerce como Casas Bahia.\n\nChamado: ${ticketNumber}\nContexto: ${context}\n\nLogs:\n${logs}\n\nExplique em português simples, sem presumir que conheço jargões:\n1. O que aconteceu e qual linha indica a causa provável?\n2. Qual é a causa raiz e como ela provoca o problema para o cliente?\n3. Qual regra de governança de APIs ou boa prática Java evita isso?\n4. Sugira um ajuste seguro e explique como eu poderia testá-lo.\nNão invente informações que não aparecem nos logs; indique o que ainda precisaria ser investigado.`;
}

function scenario(
  data: Omit<
    IncidentScenario,
    "aiPromptTemplate" | "recommendedConceptId" | "recommendedConceptTitle" | "payloadSnippet"
  > &
    Required<
      Pick<IncidentScenario, "recommendedConceptId" | "recommendedConceptTitle" | "payloadSnippet">
    >,
): IncidentScenario {
  return {
    ...data,
    aiPromptTemplate: aiPrompt(data.ticketNumber, data.simpleContext, data.rawLogSnippet),
  };
}

export const INCIDENT_SCENARIOS: readonly IncidentScenario[] = [
  scenario({
    id: "inc-cb-101",
    ticketNumber: "INC-CB-101",
    title: "Busca de produtos quebrou após mudança no nome de um campo",
    level: "BÁSICO",
    severity: "P2 - ALTO",
    serviceName: "api-busca-catalogo",
    simpleContext:
      "A equipe de Busca mudou o campo `nomeProduto` para `titulo` na API que o aplicativo já usa. Como o endereço continuou igual e a mudança não criou uma versão `/v2/`, o app Casas Bahia não consegue mais mostrar os nomes dos produtos.",
    governanceRule:
      "Mudanças que alteram o formato dos dados precisam preservar a versão antiga ou criar uma nova versão, como `/v2/`. Avise as equipes consumidoras e planeje a migração antes de desligar a versão anterior.",
    rawLogSnippet: `2026-11-24T13:04:12.418Z ERROR [mobile-api-worker-14] c.b.search.ProductSearchClient - Falha ao montar resultados da busca\ncom.fasterxml.jackson.databind.exc.UnrecognizedPropertyException: Unrecognized field "titulo" (class com.casasbahia.app.ProductResult), not marked as ignorable\n    at com.fasterxml.jackson.databind.ObjectMapper._convert(ObjectMapper.java:4632)\n    at com.casasbahia.app.ProductSearchClient.mapResponse(ProductSearchClient.java:42)\n    at com.casasbahia.app.SearchController.search(SearchController.java:81)\n    at org.springframework.web.servlet.FrameworkServlet.doGet(FrameworkServlet.java:898)`,
    culpritLineFragment: "ProductSearchClient.mapResponse(ProductSearchClient.java:42)",
    question:
      "O app ainda espera o campo antigo `nomeProduto`, mas a resposta agora traz `titulo`. Qual foi a falha no contrato da API?",
    options: [
      option(
        "a",
        "A equipe mudou o formato da resposta sem criar uma nova versão da API nem manter o campo antigo durante a migração.",
        true,
        "Certo. O aplicativo foi construído para receber `nomeProduto`, mas recebeu `titulo`. Como a mudança foi feita no mesmo contrato, clientes existentes quebraram.",
      ),
      option(
        "b",
        "O celular perdeu conexão com a internet antes de chamar a API.",
        false,
        "A conexão chegou à API: o erro mostra que o aplicativo recebeu uma resposta e falhou ao converter seus campos.",
      ),
      option(
        "c",
        "A busca retornou HTTP 404 porque não existe nenhum produto no catálogo.",
        false,
        "A falha registrada é de conversão do JSON, não de produto inexistente. Um 404 também não explicaria o campo `titulo` desconhecido.",
      ),
      option(
        "d",
        "O aplicativo precisa aceitar qualquer nome de campo sem conferir o contrato.",
        false,
        "Ignorar qualquer campo pode esconder mudanças incompatíveis e exibir dados incorretos. O contrato precisa ser versionado e combinado entre as equipes.",
      ),
    ],
    recommendedFix: `// Manter a resposta antiga e publicar a nova versão
GET /api/v2/busca/produtos

// Durante a migração, a v1 continua retornando "nomeProduto".
// Documentar os campos, avisar os consumidores e combinar uma data
// para encerrar a v1 somente após a migração dos aplicativos.`,
    relatedPlaybookModule: "fundamentals",
    recommendedConceptId: "polimorfismo-interfaces",
    recommendedConceptTitle: "Polimorfismo, Interfaces",
    payloadSnippet: {
      method: "GET",
      endpoint: "/api/v1/catalogo/produtos/CB-7742",
      headers: {
        Accept: "application/json",
        "X-Correlation-Id": "cb-101-7742",
        "X-Channel": "APP",
      },
      responseStatus: 200,
      responseHeaders: {
        "Content-Type": "application/json",
        "API-Version": "v1 (contrato alterado sem versionamento)",
      },
      responseBody: JSON.stringify(
        {
          productSku: "CB-7742",
          titulo: "Fone Bluetooth",
          price: 199.9,
        },
        null,
        2,
      ),
    },
  }),
  scenario({
    id: "inc-cb-102",
    ticketNumber: "INC-CB-102",
    title: "Pagamento sem identificadores para acompanhar a compra",
    level: "BÁSICO",
    severity: "P2 - ALTO",
    serviceName: "api-pagamentos-checkout",
    simpleContext:
      "Uma compra aparece como aprovada no Checkout, mas a equipe de Pagamentos não encontra o pedido nos próprios logs. As chamadas internas chegaram sem os identificadores que permitem ligar os registros das duas equipes.",
    governanceRule:
      "Propague `X-Correlation-Id` em todas as chamadas de uma mesma operação e informe `X-Channel` para identificar de onde veio a compra, por exemplo aplicativo, site ou loja.",
    rawLogSnippet: `2026-11-24T13:09:45.902Z WARN  [payment-api-worker-31] c.b.payment.PaymentController - Requisição recebida sem contexto de rastreio\nrequestId: <ausente>\nX-Correlation-Id: <ausente>\nX-Channel: <ausente>\n    at com.casasbahia.payment.RequestContextFilter.doFilter(RequestContextFilter.java:37)\n    at com.casasbahia.payment.PaymentController.authorize(PaymentController.java:77)\n    at com.casasbahia.checkout.CheckoutOrchestrator.pay(CheckoutOrchestrator.java:39)`,
    culpritLineFragment: "PaymentController.authorize(PaymentController.java:77)",
    question:
      "Por que as equipes não conseguem seguir o caminho da compra entre Checkout e Pagamentos?",
    options: [
      option(
        "a",
        "A chamada não enviou `X-Correlation-Id` nem `X-Channel`, então os logs não conseguem ligar o pagamento ao pedido e ao canal de origem.",
        true,
        "Certo. Sem um identificador comum, cada serviço registra a chamada como se fosse uma operação isolada. O canal também ajuda a entender se o problema veio do app, site ou loja.",
      ),
      option(
        "b",
        "O cabeçalho `Content-Type` está ausente, o que impede qualquer registro de log.",
        false,
        "Content-Type descreve o formato do corpo da requisição; não substitui identificadores para rastrear a operação entre serviços.",
      ),
      option(
        "c",
        "O valor do pedido é baixo demais para aparecer nos logs.",
        false,
        "O valor do pedido não determina a presença nos logs. O próprio registro mostra que faltam os cabeçalhos de rastreio.",
      ),
      option(
        "d",
        "A equipe deve procurar somente pelo endereço IP do cliente.",
        false,
        "O IP pode ser compartilhado, mudar ou estar oculto por proxies. Não substitui um identificador único propagado pela jornada da compra.",
      ),
    ],
    recommendedFix: `// Enviar os mesmos identificadores em toda chamada da jornada
POST /api/pagamentos/autorizar
X-Correlation-Id: 7f4e2d90-9a3b-4b1f-a0de-5123cb101000
X-Channel: APP

// Validar os headers na entrada e incluí-los nos logs estruturados
// de Checkout, Pagamentos e demais serviços chamados.`,
    relatedPlaybookModule: "jdbc",
    recommendedConceptId: "i-o-hierarquia-buffer-try-closable-interface",
    recommendedConceptTitle: "I/O, Hierarquia, Buffer e interface Closable",
    payloadSnippet: {
      method: "POST",
      endpoint: "/api/pagamentos/autorizar",
      headers: {
        "Content-Type": "application/json",
        "X-Correlation-Id": "ausente (causa do incidente)",
        "X-Channel": "ausente (causa do incidente)",
      },
      requestBody: JSON.stringify(
        {
          orderId: "CB-102-88412",
          amount: 149.9,
          paymentMethod: "CREDIT_CARD",
        },
        null,
        2,
      ),
      responseStatus: 202,
      responseHeaders: {
        "Content-Type": "application/json",
      },
      responseBody: JSON.stringify(
        {
          status: "accepted",
          paymentId: "PAY-102-88412",
          traceable: false,
        },
        null,
        2,
      ),
    },
  }),
  scenario({
    id: "inc-cb-103",
    ticketNumber: "INC-CB-103",
    title: "CPF digitado errado aparece como falha interna do Checkout",
    level: "BÁSICO",
    severity: "P3 - MÉDIO",
    serviceName: "api-checkout",
    simpleContext:
      "Clientes que digitam um CPF incompleto recebem uma mensagem de erro interno. O dado inválido deveria ser explicado para a pessoa e não contado como defeito do servidor.",
    governanceRule:
      "Use HTTP 400 para dados enviados incorretamente e retorne um detalhe de erro legível no formato RFC 7807 (`application/problem+json`). Reserve HTTP 500 para falhas inesperadas do serviço.",
    rawLogSnippet: `2026-11-24T13:12:00.014Z ERROR [checkout-worker-2] c.b.checkout.CustomerValidator - CPF inválido tratado como erro interno\nPOST /api/checkout/pedidos -> HTTP 500\nContent-Type: application/json\n{"message":"Internal Server Error"}\n    at com.casasbahia.checkout.CustomerValidator.validateCpf(CustomerValidator.java:53)\n    at com.casasbahia.checkout.CheckoutService.createOrder(CheckoutService.java:84)\n    at com.casasbahia.checkout.CheckoutController.create(CheckoutController.java:31)`,
    culpritLineFragment: "CustomerValidator.validateCpf(CustomerValidator.java:53)",
    question:
      "O CPF foi enviado incompleto pelo cliente. Qual resposta HTTP representa corretamente esse caso?",
    options: [
      option(
        "a",
        "HTTP 400 com um detalhe RFC 7807 dizendo que o CPF precisa ter 11 dígitos.",
        true,
        "Certo. A pessoa pode corrigir o dado, então é uma requisição inválida (400), não uma falha interna. RFC 7807 dá uma resposta padronizada que o app pode apresentar.",
      ),
      option(
        "b",
        "HTTP 500, pois toda validação que falha significa que o servidor parou de funcionar.",
        false,
        "HTTP 500 deve indicar um problema inesperado no serviço. Um CPF incompleto é um dado que o cliente pode corrigir.",
      ),
      option(
        "c",
        "HTTP 200 com o pedido criado usando um CPF vazio.",
        false,
        "Aceitar um pedido sem CPF válido cria dados incorretos e pode violar regras de negócio e validação.",
      ),
      option(
        "d",
        "HTTP 404 porque o CPF não foi encontrado no cadastro.",
        false,
        "O caso descrito é um formato inválido enviado na requisição. Não é uma busca de recurso inexistente.",
      ),
    ],
    recommendedFix: `// Responder com HTTP 400 e formato RFC 7807
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "/problems/cpf-invalido",
  "title": "Confira o CPF",
  "status": 400,
  "detail": "O CPF precisa ter 11 dígitos."
}`,
    relatedPlaybookModule: "exceptions",
    recommendedConceptId: "exception-hierarquia-das-classes",
    recommendedConceptTitle: "Exception, Hierarquia das Classes",
    payloadSnippet: {
      method: "POST",
      endpoint: "/api/checkout/pedidos",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/problem+json",
        "X-Correlation-Id": "cb-103-checkout",
        "X-Channel": "APP",
      },
      requestBody: JSON.stringify(
        {
          customer: {
            cpf: "12345",
          },
          items: [{ sku: "CB-7742", quantity: 1 }],
        },
        null,
        2,
      ),
      responseStatus: 500,
      responseHeaders: {
        "Content-Type": "application/json",
      },
      responseBody: JSON.stringify(
        {
          message: "Internal Server Error",
        },
        null,
        2,
      ),
    },
  }),
  scenario({
    id: "inc-cb-201",
    ticketNumber: "INC-CB-201",
    title: "API Gateway limita as consultas de preço durante o pico de vendas",
    level: "AVANÇADO",
    severity: "P1 - CRÍTICO",
    serviceName: "api-gateway-catalogo",
    simpleContext:
      "No início de uma campanha, muitas pessoas consultaram preços ao mesmo tempo. O Gateway respondeu 429, ou seja, pediu que algumas chamadas esperassem. O app precisa lidar com essa resposta sem repetir a chamada sem parar.",
    governanceRule:
      "Defina limites de chamadas por canal e consumidor, informe `Retry-After` quando possível e use tentativas graduais com espera (backoff) no cliente. Não faça novas tentativas imediatas em ciclo.",
    rawLogSnippet: `2026-11-24T13:18:09.112Z WARN  [gateway-rate-limiter] c.b.gateway.RateLimitFilter - Limite de chamadas excedido\nGET /api/v1/catalogo/precos?sku=CB-7742 -> HTTP 429 Too Many Requests\nX-Channel: APP\nX-RateLimit-Limit: 100\nX-RateLimit-Remaining: 0\n    at com.casasbahia.gateway.RateLimitFilter.apply(RateLimitFilter.java:63)\n    at com.casasbahia.gateway.ApiGateway.route(ApiGateway.java:47)`,
    culpritLineFragment: "RateLimitFilter.apply(RateLimitFilter.java:63)",
    question:
      "O que significa HTTP 429 e como o app deve reagir sem piorar o pico?",
    options: [
      option(
        "a",
        "O limite de chamadas foi atingido; o app deve respeitar `Retry-After` e tentar novamente com espera crescente e controlada.",
        true,
        "Certo. 429 é uma pausa por excesso de chamadas, não uma falha permanente. Esperar antes de tentar de novo reduz a pressão no Gateway e ajuda todos os canais a se recuperarem.",
      ),
      option(
        "b",
        "O produto não existe; o app deve repetir a chamada imediatamente até receber 200.",
        false,
        "Produto inexistente costuma ser indicado por 404. Repetir imediatamente um 429 aumenta ainda mais o número de chamadas.",
      ),
      option(
        "c",
        "A senha do aplicativo expirou; é preciso pedir login em todas as tentativas.",
        false,
        "O log mostra que o Gateway aplicou um limite de chamadas, não um problema de autenticação.",
      ),
      option(
        "d",
        "O Gateway caiu completamente; os clientes devem remover todos os limites.",
        false,
        "O Gateway está respondendo e informando que o limite foi alcançado. Remover limites aumenta o risco de sobrecarga.",
      ),
    ],
    recommendedFix: `// O Gateway informa quando o cliente pode tentar novamente
HTTP/1.1 429 Too Many Requests
Retry-After: 3
X-RateLimit-Remaining: 0

// No cliente: tentar novamente após 3s e aumentar a espera
// gradualmente, com limite de tentativas e variação aleatória.`,
    relatedPlaybookModule: "threads",
    recommendedConceptId: "collection-map",
    recommendedConceptTitle: "Collection Map",
    payloadSnippet: {
      method: "GET",
      endpoint: "/api/v1/catalogo/precos?sku=CB-7742",
      headers: {
        Accept: "application/json",
        "X-Correlation-Id": "cb-201-price-check",
        "X-Channel": "APP",
      },
      responseStatus: 429,
      responseHeaders: {
        "Content-Type": "application/problem+json",
        "Retry-After": "3",
        "X-RateLimit-Limit": "100",
        "X-RateLimit-Remaining": "0",
      },
      responseBody: JSON.stringify(
        {
          type: "/problems/limite-de-chamadas",
          title: "Muitas consultas em pouco tempo",
          status: 429,
          detail: "Aguarde 3 segundos antes de tentar novamente.",
        },
        null,
        2,
      ),
    },
  }),
  scenario({
    id: "inc-cb-202",
    ticketNumber: "INC-CB-202",
    title: "Consulta de frete lenta prende o carrinho e impede novas compras",
    level: "AVANÇADO",
    severity: "P1 - CRÍTICO",
    serviceName: "api-carrinho-frete",
    simpleContext:
      "A transportadora parceira está respondendo muito devagar. O Checkout fica esperando cada resposta e ocupa suas threads até parar de atender outras pessoas. Semanas atrás, o mesmo serviço também ficou fora do ar.",
    governanceRule:
      "Chamadas a serviços externos precisam de timeout curto e Circuit Breaker. Quando o parceiro falha repetidamente, o Circuit Breaker pausa chamadas por um período e permite uma resposta alternativa, em vez de prender todas as threads.",
    rawLogSnippet: `2026-11-24T13:20:51.004Z ERROR [http-nio-8080-exec-58] c.b.checkout.ShippingQuoteClient - Tempo limite excedido ao consultar frete\njava.net.SocketTimeoutException: Read timed out after 30000ms\n    at com.casasbahia.shipping.ShippingQuoteClient.getQuote(ShippingQuoteClient.java:58)\n    at com.casasbahia.checkout.CartService.calculateDelivery(CartService.java:112)\n    at com.casasbahia.checkout.CheckoutController.getCart(CheckoutController.java:44)\n2026-11-24T13:21:21.041Z WARN  [tomcat-connection-pool] Threads ocupadas: 200/200`,
    culpritLineFragment: "ShippingQuoteClient.getQuote(ShippingQuoteClient.java:58)",
    question:
      "Por que uma lentidão na transportadora acabou travando o carrinho para todo mundo?",
    options: [
      option(
        "a",
        "A chamada externa esperou 30 segundos sem proteção. Sem timeout curto e Circuit Breaker, cada espera ocupa uma thread do Checkout até não sobrarem threads para atender outras pessoas.",
        true,
        "Certo. O parceiro lento fez o Checkout esperar por muito tempo. Como não havia proteção para interromper chamadas e pausar novas tentativas, as threads foram se acumulando até o servidor parar de responder.",
      ),
      option(
        "b",
        "O método getQuote() retornou preço zero, por isso o servidor ficou sem memória.",
        false,
        "O log registra SocketTimeoutException e todas as threads ocupadas. Não há indicação de cálculo de preço zero ou falta de memória.",
      ),
      option(
        "c",
        "O app está enviando `X-Channel: APP` em vez de `X-Channel: SITE`.",
        false,
        "O log aponta espera de rede com o parceiro de frete. O canal não explica threads presas por 30 segundos.",
      ),
      option(
        "d",
        "Aumentar o tempo limite para dois minutos dará ao parceiro mais tempo e resolverá o bloqueio.",
        false,
        "Aumentar a espera mantém cada thread ocupada por mais tempo e pode piorar o bloqueio em cascata.",
      ),
    ],
    recommendedFix: `// Definir timeout curto e Circuit Breaker na chamada ao parceiro
@CircuitBreaker(name = "cotacaoFrete", fallbackMethod = "freteAlternativo")
@TimeLimiter(name = "cotacaoFrete")
public CompletableFuture<Cotacao> consultarFrete(Carrinho carrinho) {
    return freteClient.consultarAsync(carrinho)
        .orTimeout(2, TimeUnit.SECONDS);
}

// Se o parceiro continuar falhando, pausar chamadas por alguns segundos
// e apresentar uma estimativa ou mensagem de indisponibilidade.`,
    relatedPlaybookModule: "threads",
    recommendedConceptId: "threads-synchronized",
    recommendedConceptTitle: "Threads, synchronized",
    payloadSnippet: {
      method: "POST",
      endpoint: "/api/v1/frete/cotacoes",
      headers: {
        "Content-Type": "application/json",
        "X-Correlation-Id": "cb-202-shipping-quote",
        "X-Channel": "APP",
      },
      requestBody: JSON.stringify(
        {
          postalCode: "01310-100",
          items: [{ sku: "CB-7742", quantity: 1 }],
        },
        null,
        2,
      ),
      responseStatus: 504,
      responseHeaders: {
        "Content-Type": "application/problem+json",
        "X-Correlation-Id": "cb-202-shipping-quote",
      },
      responseBody: JSON.stringify(
        {
          type: "/problems/timeout-frete",
          title: "Cotação de frete demorou demais",
          status: 504,
          detail: "O parceiro de frete não respondeu dentro do tempo limite.",
        },
        null,
        2,
      ),
    },
  }),
  scenario({
    id: "inc-cb-203",
    ticketNumber: "INC-CB-203",
    title: "Carnê Digital apresenta diferença de centavos no valor das parcelas",
    level: "AVANÇADO",
    severity: "P2 - ALTO",
    serviceName: "api-carne-digital",
    simpleContext:
      "Ao recalcular o Carnê Digital, algumas compras ficam com a soma das parcelas um centavo diferente do total aprovado. Isso causa divergência na cobrança e na conciliação financeira.",
    governanceRule:
      "Valores financeiros devem usar `BigDecimal`, escala e regra de arredondamento definidas. Não use `double` ou `float` para representar dinheiro nem compare valores decimais com `==`.",
    rawLogSnippet: `2026-11-24T13:25:12.207Z ERROR [carne-recalc-worker-3] c.b.carne.InstallmentCalculator - Soma das parcelas diferente do total autorizado\ncom.casasbahia.carne.InstallmentMismatchException: soma=100.00999999999999, total=100.01, pedido=CB-203-8812\n    at com.casasbahia.carne.InstallmentCalculator.validateTotal(InstallmentCalculator.java:63)\n    at com.casasbahia.carne.DigitalCarnetService.recalculate(DigitalCarnetService.java:101)\n    at com.casasbahia.carne.CarnetController.getSchedule(CarnetController.java:55)`,
    culpritLineFragment: "InstallmentCalculator.validateTotal(InstallmentCalculator.java:63)",
    question:
      "Por que a soma das parcelas chega como `100.00999999999999` em vez de `100.01`?",
    options: [
      option(
        "a",
        "O cálculo usa `double`, que não representa com exatidão algumas frações decimais. Os pequenos arredondamentos se acumulam ao somar as parcelas.",
        true,
        "Certo. `double` guarda números em formato binário e algumas quantias em reais ficam aproximadas. Ao somar várias parcelas, a diferença aparece e pode afetar cobrança e conciliação.",
      ),
      option(
        "b",
        "O banco arredonda todos os valores para baixo ao salvar uma parcela.",
        false,
        "O log mostra a divergência dentro do cálculo Java. Não há evidência de que o banco alterou os valores.",
      ),
      option(
        "c",
        "O sistema precisa usar `float`, porque esse tipo representa centavos com precisão exata.",
        false,
        "`float` também usa aproximação binária e tem menos precisão que `double`; não é apropriado para dinheiro.",
      ),
      option(
        "d",
        "A API está devolvendo uma versão antiga do pedido por falta do cabeçalho de canal.",
        false,
        "O erro reportado é uma diferença numérica na soma das parcelas. O cabeçalho de canal não corrige a precisão do cálculo.",
      ),
    ],
    recommendedFix: `// Usar BigDecimal a partir de texto e definir a escala
BigDecimal total = new BigDecimal("100.01");
BigDecimal parcela = total.divide(
    BigDecimal.valueOf(3),
    2,
    RoundingMode.HALF_UP
);

// Ajustar a última parcela para que a soma feche exatamente com o total.`,
    relatedPlaybookModule: "fundamentals",
    recommendedConceptId: "tipos-primitivos",
    recommendedConceptTitle: "Tipos Primitivos",
    payloadSnippet: {
      method: "POST",
      endpoint: "/api/v1/carne-digital/recalcular",
      headers: {
        "Content-Type": "application/json",
        "X-Correlation-Id": "cb-203-installments",
        "X-Channel": "APP",
      },
      requestBody: JSON.stringify(
        {
          orderId: "CB-203-8812",
          authorizedTotal: 30.3,
          installments: 3,
        },
        null,
        2,
      ),
      responseStatus: 500,
      responseHeaders: {
        "Content-Type": "application/problem+json",
        "X-Correlation-Id": "cb-203-installments",
      },
      responseBody: JSON.stringify(
        {
          type: "/problems/divergencia-de-parcelas",
          title: "Não foi possível fechar o cálculo do carnê",
          status: 500,
          detail: "soma=30.299999999999997, total=30.30",
        },
        null,
        2,
      ),
    },
  }),
  ...[
    {
      number: "104", title: "Pix duplicado após nova tentativa de pagamento", service: "api-pix",
      context: "Após perder a resposta do pagamento Pix, o aplicativo tentou novamente e criou uma segunda cobrança.",
      rule: "Use uma chave de idempotência por operação e devolva o resultado anterior quando a mesma solicitação for repetida.",
      log: "POST /api/v1/pix/cobrancas -> HTTP 201; pedido CB-104 recebeu duas cobranças",
      question: "Como impedir a criação de uma segunda cobrança quando a resposta se perde?",
      correct: "Repetir a chamada com a mesma chave de idempotência e retornar a cobrança já criada.",
      incorrect: "Gerar uma nova chave a cada tentativa para aceitar todos os pagamentos.",
      fix: "Exija Idempotency-Key e associe sua chave, corpo e resultado à operação de forma transacional.",
      concept: "collection-map", conceptTitle: "Collection Map", endpoint: "/api/v1/pix/cobrancas",
    },
    {
      number: "105", title: "Estoque indisponível aparece como erro interno", service: "api-estoque",
      context: "Um produto acabou no estoque, mas o carrinho recebeu HTTP 500 em vez de uma resposta que explique a indisponibilidade.",
      rule: "Informe conflitos de negócio com um código adequado e detalhe legível; não trate falta de estoque como pane inesperada.",
      log: "POST /api/v1/estoque/reservas -> HTTP 500; SKU CB-105 sem unidades disponíveis",
      question: "Que resposta ajuda o aplicativo a lidar com a falta de estoque?",
      correct: "Retornar HTTP 409 com um problema JSON indicando que o estoque está indisponível.",
      incorrect: "Retornar HTTP 200 e confirmar uma reserva que não existe.",
      fix: "Mapeie a indisponibilidade para HTTP 409 application/problem+json, sem revelar detalhes internos.",
      concept: "exception-try-catch-e-finally", conceptTitle: "Exception, try, catch e finally", endpoint: "/api/v1/estoque/reservas",
    },
    {
      number: "106", title: "Preço do catálogo difere entre loja e aplicativo", service: "api-catalogo-omnichannel",
      context: "O catálogo não recebeu o canal de venda e aplicou uma promoção da loja física a uma consulta feita no aplicativo.",
      rule: "Documente e valide o canal da requisição para aplicar preços e promoções compatíveis com o consumidor.",
      log: "GET /api/v1/catalogo/precos -> canal ausente; promoção de loja aplicada ao app",
      question: "Como evitar a aplicação da promoção ao canal errado?",
      correct: "Validar e encaminhar X-Channel para calcular o preço no canal correto.",
      incorrect: "Ignorar o canal e devolver sempre a primeira promoção encontrada.",
      fix: "Documente X-Channel, valide seus valores permitidos e teste cada canal de venda.",
      concept: "string-principais-operacoes", conceptTitle: "String, Principais Operações", endpoint: "/api/v1/catalogo/precos",
    },
    {
      number: "204", title: "Retentativas de Pix geram cobrança duplicada no pico", service: "api-pix-retry",
      context: "Durante uma campanha, várias tentativas simultâneas com a mesma chave Pix criaram cobranças duplicadas.",
      rule: "Garanta idempotência também em chamadas simultâneas com restrição única e persistência transacional.",
      log: "POST /api/v1/pix/cobrancas -> chave repetida; duas transações simultâneas inseridas",
      question: "Por que verificar a chave apenas em memória não é suficiente?",
      correct: "Dois servidores podem verificar ao mesmo tempo; a garantia precisa ser atômica no armazenamento compartilhado.",
      incorrect: "Basta aumentar o timeout e permitir que cada servidor gere uma cobrança.",
      fix: "Use uma restrição única para a chave e grave operação e resultado atomicamente; devolva o resultado existente.",
      concept: "threads-synchronized", conceptTitle: "Threads, synchronized", endpoint: "/api/v1/pix/cobrancas",
    },
    {
      number: "205", title: "Estoque vendido duas vezes na Black Friday", service: "api-reserva-estoque",
      context: "Duas compras tentaram reservar a última unidade ao mesmo tempo e o saldo ficou negativo.",
      rule: "A reserva precisa verificar e atualizar o saldo de forma atômica, dentro de uma transação.",
      log: "POST /api/v1/estoque/reservas -> duas reservas confirmadas para a última unidade",
      question: "Como evitar que duas compras reservem a mesma última unidade?",
      correct: "Usar uma atualização atômica condicionada ao saldo disponível e confirmar a transação.",
      incorrect: "Ler o saldo antes e gravar depois, sem controle de concorrência.",
      fix: "Atualize o estoque com condição de saldo e confirme a reserva na mesma transação; trate conflitos.",
      concept: "threads-synchronized", conceptTitle: "Threads, synchronized", endpoint: "/api/v1/estoque/reservas",
    },
    {
      number: "206", title: "Catálogo omnichannel entrega preço antigo pelo cache", service: "api-catalogo-cache",
      context: "Depois de atualizar uma promoção, o aplicativo continuou mostrando o preço antigo que estava guardado no cache.",
      rule: "Defina validade e invalidação do cache para alterações de preço, considerando produto e canal.",
      log: "GET /api/v1/catalogo/precos -> cache HIT; versão do preço anterior à atualização",
      question: "Qual ação reduz a chance de exibir uma promoção vencida?",
      correct: "Invalidar o cache do produto e canal após a alteração e definir um prazo de validade.",
      incorrect: "Manter o cache indefinidamente para evitar todas as consultas ao catálogo.",
      fix: "Invalide por produto e canal ao publicar a alteração; defina TTL e monitore a versão servida.",
      concept: "collection-map", conceptTitle: "Collection Map", endpoint: "/api/v1/catalogo/precos",
    },
  ].map((item) => {
    const isGet = item.endpoint.includes("/catalogo/");
    const stockFailure = item.number === "105";
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Correlation-Id": `exemplo-${item.number}`,
    };
    if (item.number !== "106") headers["X-Channel"] = "APP";
    if (!isGet) headers["Content-Type"] = "application/json";
    if (item.number === "104" || item.number === "204") headers["Idempotency-Key"] = "pedido-123";
    return scenario({
      id: `inc-cb-${item.number}`, ticketNumber: `INC-CB-${item.number}`, title: item.title,
      level: item.number.startsWith("1") ? "BÁSICO" : "AVANÇADO",
      severity: item.number.startsWith("1") ? "P2 - ALTO" : "P1 - CRÍTICO",
      serviceName: item.service, simpleContext: item.context, governanceRule: item.rule,
      rawLogSnippet: item.log, culpritLineFragment: item.log, question: item.question,
      options: [
        option("a", item.correct, true, `Correto. ${item.fix}`),
        option("b", item.incorrect, false, `Essa abordagem não resolve o problema. ${item.rule}`),
      ],
      recommendedFix: item.fix, relatedPlaybookModule: "collections",
      recommendedConceptId: item.concept, recommendedConceptTitle: item.conceptTitle,
      payloadSnippet: {
        method: isGet ? "GET" : "POST", endpoint: item.endpoint,
        headers,
        ...(isGet ? {} : { requestBody: JSON.stringify({ pedido: `CB-${item.number}`, sku: "CB-7742" }, null, 2) }),
        responseStatus: stockFailure ? 500 : isGet ? 200 : 201,
        responseBody: JSON.stringify(
          stockFailure ? { message: "Internal Server Error" }
            : isGet ? { sku: "CB-7742", preco: item.number === "206" ? 299.9 : 199.9, canal: "LOJA" }
              : { pedido: `CB-${item.number}`, status: "CRIADO" },
          null, 2,
        ),
      },
    });
  }),
];

export function getIncidentScenarios(): readonly IncidentScenario[] {
  return INCIDENT_SCENARIOS;
}

export function getIncidentDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getDailyIncidentScenario(date = new Date()): IncidentScenario {
  const today = getIncidentDate(date);
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = (hash << 5) - hash + today.charCodeAt(i);
    hash |= 0;
  }
  return INCIDENT_SCENARIOS[Math.abs(hash) % INCIDENT_SCENARIOS.length];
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
  if (getDailyIncidentScenario(date).id !== scenarioId) {
    throw new Error("Este não é o chamado prioritário de hoje.");
  }
  const history = getDailyIncidentHistory();
  history[getIncidentDate(date)] = scenarioId;
  window.localStorage.setItem(DAILY_INCIDENT_STREAK_KEY, JSON.stringify(history));
  void syncIncidentResolutions();
}

export function getDailyIncidentStreak(history: DailyIncidentHistory, date = new Date()): number {
  const day = new Date(`${getIncidentDate(date)}T00:00:00.000Z`);
  if (!history[getIncidentDate(day)]) day.setUTCDate(day.getUTCDate() - 1);
  let streak = 0;
  while (history[getIncidentDate(day)]) {
    streak += 1;
    day.setUTCDate(day.getUTCDate() - 1);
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
          loaded = parsed as Record<string, StoredIncidentResolution>;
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
  };

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        INCIDENT_LAB_STORAGE_KEY,
        JSON.stringify({ ...current, [selectedScenario.id]: resolution }),
      );
    } catch {
      // Ignore storage write errors.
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

// A sequência diária: quantos dias seguidos (UTC) terminam em lastDateUtc. Quem lê decide se ela ainda está viva.
export interface IncidentStreakRecord {
  currentStreak: number;
  lastDateUtc: string;
}

function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00.000Z`);

  day.setUTCDate(day.getUTCDate() - 1);
  return getIncidentDate(day);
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
      joined[day] = getDailyIncidentScenario(new Date(`${day}T00:00:00.000Z`)).id;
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
