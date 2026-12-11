import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map();
globalThis.document = { addEventListener() {}, visibilityState: "visible" };
globalThis.window = {
  addEventListener() {},
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const incidents = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
const governance = await vite.ssrLoadModule("/src/services/apiGovernanceService.ts");
const guide = await vite.ssrLoadModule("/src/services/apiInterpretationGuide.ts");
const approval = await vite.ssrLoadModule("/src/services/apiApprovalService.ts");
const report = await vite.ssrLoadModule("/src/services/reportExportService.ts");
const playbook = await vite.ssrLoadModule("/src/services/architecturePlaybookService.ts");
const sync = await vite.ssrLoadModule("/src/services/governanceSync.ts");
const metrics = await vite.ssrLoadModule("/src/services/governanceMetrics.ts");
const gateway = await vite.ssrLoadModule("/src/services/internalGovernanceGuide.ts");
const traffic = await vite.ssrLoadModule("/src/services/gatewayTrafficService.ts");
const activities = await vite.ssrLoadModule("/src/services/engineeringActivityService.ts");
const glossary = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
const permissions = await vite.ssrLoadModule("/src/platform/identity/permissions.ts");
const navigation = await vite.ssrLoadModule("/src/platform/experience/navigation.ts");
const trafficLab = await vite.ssrLoadModule("/src/pages/ApiGovernance/GatewayTrafficLab.tsx");
const guideTopics = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiGuideTopics.tsx");
const interpretationGuide = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiInterpretationGuide.tsx");
const approvalInbox = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiApprovalInbox.tsx");
const concepts = await vite.ssrLoadModule("/src/generated/concepts.json");
const videos = await vite.ssrLoadModule("/src/generated/videoManifest.json");
test.after(() => vite.close());

test("apprentice glossary catalog is complete, unique and has no empty explanations", () => {
  const terms = glossary.getAllGlossaryTerms();
  assert.ok(terms.length >= 30);
  assert.deepEqual(glossary.getGlossaryCategories(), [
    "Redes & APIs", "Arquitetura & Nuvem", "Rotina de Engenharia", "Java & Fundamentos",
  ]);
  assert.equal(new Set(terms.map((item) => item.id)).size, terms.length);
  assert.equal(new Set(terms.map((item) => item.term.toLocaleLowerCase("pt-BR"))).size, terms.length);
  for (const item of terms) {
    for (const field of ["id", "term", "category", "simpleDefinition", "everydayAnalogy", "technicalContext"]) {
      assert.equal(typeof item[field], "string");
      assert.ok(item[field].trim(), `${item.id} has an empty ${field}`);
    }
    assert.match(item.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(Array.isArray(item.tags) && item.tags.length > 0 && item.tags.every((tag) => tag.trim()));
  }
});

test("apprentice glossary filters by category, accented text and tags", () => {
  assert.ok(glossary.filterGlossaryTerms("", "Redes & APIs").every((item) => item.category === "Redes & APIs"));
  assert.equal(glossary.filterGlossaryTerms("idempotencia", null)[0].id, "idempotencia");
  assert.equal(glossary.filterGlossaryTerms("pool", "Arquitetura & Nuvem")[0].id, "pool-conexoes");
  assert.equal(glossary.filterGlossaryTerms("PreparedStatement", null)[0].id, "jdbc");
  assert.equal(glossary.filterGlossaryTerms("texto que não existe", null).length, 0);
});

test("glossary route is learning-accessible for students and managers", () => {
  for (const role of ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"]) {
    assert.equal(permissions.canAccessRoute({ role }, "/glossary"), true, role);
    const groups = navigation.navigationFor(role, { role, permissions: new Set(["learning:use"]) });
    assert.ok(groups.flatMap((group) => group.items).some((item) => item.to === "/glossary"), role);
  }
});

test("incident catalog preserves legacy tickets and includes thirty-two complete synthetic scenarios", () => {
  const pool = incidents.getIncidentScenarios();
  assert.equal(pool.length, 32);
  assert.equal(new Set(pool.map((item) => item.id)).size, pool.length);
  for (const prefix of ["1", "2"]) {
    for (let number = 1; number <= 6; number++) {
      const ticket = `INC-CB-${prefix}0${number}`;
      const item = pool.find((entry) => entry.ticketNumber === ticket);
      assert.ok(item, ticket);
      assert.equal(item.level, prefix === "1" ? "BÁSICO" : "AVANÇADO");
      assert.equal(item.options.filter((option) => option.isRootCause).length, 1);
      assert.ok(item.rawLogSnippet.includes(item.culpritLineFragment));
      assert.ok(concepts.default.some((concept) => concept.id === item.recommendedConceptId));
      assert.ok(videos.default[item.recommendedConceptId]);
      assert.doesNotThrow(() => JSON.parse(item.payloadSnippet.responseBody));
      if (item.payloadSnippet.requestBody) assert.doesNotThrow(() => JSON.parse(item.payloadSnippet.requestBody));
    }
  }
  for (const item of pool) {
    assert.equal(item.options.filter((option) => option.isRootCause).length, 1, item.id);
    assert.ok(item.rawLogSnippet.includes(item.culpritLineFragment), item.id);
    assert.ok(item.simpleContext && item.governanceRule && item.recommendedFix, item.id);
    assert.ok(concepts.default.some((concept) => concept.id === item.recommendedConceptId), item.id);
    assert.doesNotThrow(() => JSON.parse(item.payloadSnippet.responseBody), item.id);
  }
  const json = JSON.parse(readFileSync(new URL("../src/data/incidentScenarios.json", import.meta.url), "utf8"));
  assert.deepEqual(new Set(json.map((item) => item.severity)), new Set(["CRITICAL", "HIGH", "MEDIUM"]));
  // Every ticket has four hypotheses, exactly one of them the root cause, and the right one does not always sit first.
  assert.ok(json.every((item) => item.options.length === 4 && item.options.map((option) => option.id).join("") === "abcd"), "four hypotheses a-d in every ticket");
  assert.ok(new Set(json.map((item) => item.options.findIndex((option) => option.isRootCause))).size >= 3, "the root cause is spread over the positions");
  assert.ok(json.every((item) => item.contextDescription && item.governanceRuleViolated && item.httpInspection?.url && item.culpritLine && item.relatedConceptId));
});

test("all incident hints are complete, progressive, and never reveal the exact correct option", () => {
  const json = JSON.parse(readFileSync(new URL("../src/data/incidentScenarios.json", import.meta.url), "utf8"));
  const scenarios = incidents.getIncidentScenarios();
  assert.equal(json.length, 32);
  assert.equal(scenarios.length, 32);

  for (const [index, item] of json.entries()) {
    const rootCause = item.options.find((option) => option.isRootCause);
    assert.ok(rootCause, item.id);
    assert.equal(item.hints.length, 3, item.id);
    assert.ok(item.hints.every((hint) => typeof hint === "string" && hint.trim().length > 0), item.id);
    assert.ok(item.hints.every((hint) => !hint.includes(rootCause.text)), item.id);
    assert.deepEqual(scenarios[index].hints, item.hints, `pistas ordenadas em ${item.id}`);
  }
});

test("daily selection follows the required UTC date hash", () => {
  const pool = incidents.getIncidentScenarios();
  for (const day of ["2026-11-24", "2026-11-25", "2027-01-01"]) {
    let hash = 0;
    for (const character of day) hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
    assert.equal(incidents.getDailyIncidentScenario(new Date(`${day}T23:59:00Z`)).id, pool[Math.abs(hash) % pool.length].id);
  }
  assert.notEqual(
    incidents.getDailyIncidentScenario(new Date("2026-11-24T12:00:00Z")).id,
    incidents.getDailyIncidentScenario(new Date("2026-11-25T12:00:00Z")).id,
  );
});

test("daily history is idempotent and streak resets after a missed UTC day", () => {
  storage.clear();
  assert.equal(incidents.DAILY_INCIDENT_STREAK_KEY, "devlife.daily_incident_streak.v1");
  storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, JSON.stringify({ "2026-11-23": "previous" }));
  assert.equal(incidents.getDailyIncidentHistory()["2026-11-23"], "previous");
  storage.clear();
  const date = new Date("2026-11-24T23:59:00Z");
  const scenario = incidents.getDailyIncidentScenario(date);
  assert.throws(() => incidents.recordDailyIncident("wrong", date));
  incidents.recordDailyIncident(scenario.id, date);
  incidents.recordDailyIncident(scenario.id, date);
  const history = incidents.getDailyIncidentHistory();
  assert.deepEqual(Object.keys(history), ["2026-11-24"]);
  assert.equal(incidents.getDailyIncidentStreak(history, date), 1);
  assert.equal(incidents.getDailyIncidentStreak(history, new Date("2026-11-25T12:00:00Z")), 1);
  assert.equal(incidents.getDailyIncidentStreak(history, new Date("2026-11-26T12:00:00Z")), 0);
  history["2026-11-25"] = "another";
  assert.equal(incidents.getDailyIncidentStreak(history, new Date("2026-11-25T12:00:00Z")), 2);
  storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, "not json");
  assert.throws(() => incidents.getDailyIncidentHistory());
});

test("previously resolved daily incidents remain visible after catalog expansion", () => {
  storage.clear();
  const date = new Date("2026-11-24T12:00:00Z");
  const selected = incidents.getDailyIncidentScenario(date);
  const legacy = incidents.getIncidentScenarios().slice(0, 12).find((item) => item.id !== selected.id);
  storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, JSON.stringify({ "2026-11-24": legacy.id }));
  const history = incidents.getDailyIncidentHistory();
  assert.equal(incidents.getDailyIncidentScenario(date, history).id, legacy.id);
  assert.equal(incidents.getDailyIncidentStreak(history, date), 1);
  assert.throws(() => incidents.recordDailyIncident(selected.id, date));
  incidents.recordDailyIncident(legacy.id, date);
  assert.equal(incidents.getDailyIncidentHistory()["2026-11-24"], legacy.id);
  assert.equal(incidents.getDailyIncidentScenario(date, { "2026-11-24": "unknown" }).id, selected.id);
  storage.clear();
});

test("audits require all answers and the right decision for each contract", () => {
  assert.equal(governance.API_GOVERNANCE_CONTRACTS.length, 8);
  for (const contract of governance.API_GOVERNANCE_CONTRACTS) {
    assert.match(contract.yaml, /^openapi: 3\.0\.3/m);
    const answers = Object.fromEntries(governance.GOVERNANCE_RULES.map((rule) => [rule.id, contract.rules[rule.id].compliant]));
    const expected = Object.values(answers).every(Boolean) ? "approve" : "reject";
    assert.equal(governance.evaluateGovernanceAudit(contract, answers, expected).correct, true);
    assert.equal(governance.evaluateGovernanceAudit(contract, answers, expected === "approve" ? "reject" : "approve").correct, false);
    assert.equal(governance.evaluateGovernanceAudit(contract, {}, expected).correct, false);
    const first = governance.GOVERNANCE_RULES[0].id;
    assert.equal(governance.evaluateGovernanceAudit(contract, { ...answers, [first]: !answers[first] }, expected).correct, false);
  }
});

test("OpenAPI catalog preserves legacy IDs and provides coherent linter annotations and reports", () => {
  const contracts = governance.getGovernanceContracts();
  assert.deepEqual(contracts.slice(0, 4).map((item) => item.id), ["checkout", "catalogo", "frete", "lojas"]);
  assert.equal(new Set(contracts.map((item) => item.id)).size, 8);
  assert.equal(governance.GOVERNANCE_RULES.length, 5);
  assert.equal(governance.getGovernanceContract("missing"), undefined);
  for (const contract of contracts) {
    assert.equal(governance.getGovernanceContract(contract.id), contract);
    const result = governance.lintGovernanceContract(contract);
    assert.equal(result.errors + result.warnings + result.successes, 5);
    assert.equal(result.score, governance.getGovernanceComplianceScore(contract));
    assert.equal(result.errors === 0, contract.expectedVerdict === "APPROVE");
    const lines = contract.yaml.trimEnd().split("\n");
    for (const finding of result.findings) {
      assert.ok(finding.notes);
      if (finding.compliant) assert.equal(finding.line, null);
      else assert.ok(Number.isInteger(finding.line) && finding.line > 0 && finding.line <= lines.length, `${contract.id}: ${finding.id}`);
    }
    const reportText = governance.buildContractAuditReport(contract);
    assert.ok(reportText.includes(contract.suggestedFix));
    assert.ok(reportText.includes(contract.squad));
    assert.match(reportText, /Simulação didática/);
  }
  assert.match(governance.getGovernanceContract("catalogo").yaml.split("\n")[governance.getGovernanceContract("catalogo").rules.rest.line - 1], /buscarProdutos/);
  assert.match(governance.getGovernanceContract("lojas").yaml.split("\n")[governance.getGovernanceContract("lojas").rules.problemDetails.line - 1], /application\/json/);
});

test("API interpretation guide covers the required methods, statuses and progressive examples", () => {
  assert.deepEqual(guide.HTTP_METHODS.map((item) => item.method), ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
  assert.deepEqual(guide.HTTP_STATUSES.map((item) => item.code), [200, 201, 204, 301, 304, 400, 401, 403, 404, 422, 429, 500, 503]);
  assert.deepEqual(guide.HTTP_HEADERS.map((item) => item.name), ["Content-Type", "Authorization", "X-Correlation-Id", "Idempotency-Key", "Accept"]);
  assert.equal(guide.API_STUDY_CASES.length, 3);
  assert.match(guide.API_STUDY_CASES[0].response, /201 Created/);
  assert.match(guide.API_STUDY_CASES[1].response, /application\/problem\+json/);
  assert.match(guide.API_STUDY_CASES[2].request, /Idempotency-Key/);
});

test("the guide has the four topics, in order, and the first one is the default", () => {
  assert.deepEqual(guide.API_GUIDE_TOPICS.map((topic) => [topic.number, topic.id]), [
    [1, "http-methods"], [2, "http-status-codes"], [3, "http-headers"], [4, "rfc-7807"],
  ]);
  for (const topic of guide.API_GUIDE_TOPICS) {
    assert.ok(topic.title && topic.summary && !topic.summary.includes("\n"), topic.id);
  }
  assert.equal(guide.DEFAULT_API_GUIDE_TOPIC, "http-methods");
  assert.equal(guide.selectApiGuideTopic("rfc-7807").number, 4);
  assert.equal(guide.selectApiGuideTopic("nope").id, "http-methods", "an unknown card leaves the first one selected");
  assert.equal(guide.selectApiGuideTopic(undefined).id, "http-methods");
  assert.equal(guide.isApiGuideTopicId("http-headers"), true);
  assert.equal(guide.isApiGuideTopicId("verbs"), false);
});

test("HTTP methods carry the action, the service-desk analogy, idempotency and a Casas Bahia example", () => {
  for (const item of guide.HTTP_METHODS) {
    assert.ok(item.action && item.analogy && item.idempotencyNote && item.example.startsWith(item.method), item.method);
    assert.equal(typeof item.idempotent, "boolean", item.method);
  }
  const byMethod = Object.fromEntries(guide.HTTP_METHODS.map((item) => [item.method, item]));
  for (const method of ["GET", "PUT", "DELETE", "OPTIONS"]) assert.equal(byMethod[method].idempotent, true, method);
  assert.equal(byMethod.POST.idempotent, false);
  assert.match(byMethod.POST.idempotencyNote, /Idempotency-Key/);
  assert.match(byMethod.GET.analogy, /ficha/);
});

test("status codes come in the four families and explain 401 x 403 and 500 x 503", () => {
  assert.deepEqual(guide.HTTP_STATUS_FAMILIES.map((family) => family.id), ["2xx", "3xx", "4xx", "5xx"]);
  assert.deepEqual(guide.HTTP_STATUS_FAMILIES.map((family) => family.title), ["Sucesso", "Redirecionamento", "Erro do Cliente", "Erro do Servidor"]);
  for (const family of guide.HTTP_STATUS_FAMILIES) {
    assert.ok(family.codes.length > 0 && family.codes.every((item) => String(item.code).startsWith(family.id[0])), family.id);
  }
  const contrasts = Object.fromEntries(guide.HTTP_STATUS_CONTRASTS.map((item) => [item.id, item]));
  assert.match(contrasts["401-vs-403"].left.text + contrasts["401-vs-403"].left.label, /token|Quem/);
  assert.match(contrasts["401-vs-403"].right.text, /permit/);
  assert.match(contrasts["500-vs-503"].left.label, /Java/);
  assert.match(contrasts["500-vs-503"].right.label, /fora|sobrecarregado/);
});

test("headers are the five vital ones, each with its role in the API Gateway, and no real token", () => {
  for (const header of guide.HTTP_HEADERS) {
    assert.ok(header.description && header.gateway && header.example.startsWith(`${header.name}:`), header.name);
  }
  const authorization = guide.HTTP_HEADERS.find((item) => item.name === "Authorization");
  assert.match(authorization.example, /^Authorization: Bearer <[^>]+>$/);
  assert.ok(!guide.HTTP_HEADERS.some((item) => /eyJ[A-Za-z0-9_-]{10,}/.test(item.example)), "a JWT-looking value");
});

test("RFC 7807 lists its six members, a commented JSON that parses and the golden rule", () => {
  const problem = guide.RFC_7807_PROBLEM_DETAILS;
  assert.equal(problem.contentType, "application/problem+json");
  assert.deepEqual(problem.fields.map((field) => field.name), ["type", "title", "status", "detail", "instance", "invalid_params"]);
  assert.deepEqual(problem.fields.filter((field) => field.extension).map((field) => field.name), ["invalid_params"]);
  const json = JSON.parse(problem.snippet.map((line) => line.code).join("\n"));
  assert.deepEqual(Object.keys(json), ["type", "title", "status", "detail", "instance", "invalid_params"]);
  assert.equal(json.status, 422);
  assert.ok(problem.snippet.filter((line) => line.comment).length >= 6, "every member is commented");
  assert.match(problem.goldenRule, /HTML/);
  assert.match(problem.goldenRule, /stack trace/i);
  assert.ok(problem.neverExpose.some((item) => /stack trace/i.test(item)));
});

test("the cards start on Verbos HTTP and each card shows its own detail and nothing else", () => {
  const render = (initialTopic) => renderToStaticMarkup(createElement(guideTopics.ApiGuideTopics, initialTopic ? { initialTopic } : {}));
  const marker = {
    "http-methods": "Ficha de atendimento",
    "http-status-codes": "Pares que mais confundem",
    "http-headers": "No API Gateway:",
    "rfc-7807": "Resposta 422 comentada",
  };
  const titles = ["Verbos HTTP", "Status Codes", "Headers de Produção", "Padrão RFC 7807"];

  const first = render();
  assert.match(first, /id="api-guide-tab-http-methods"[^>]*aria-selected="true"/, "the first card is selected by default");
  assert.equal((first.match(/aria-selected="true"/g) ?? []).length, 1);
  assert.equal((first.match(/role="tab"/g) ?? []).length, 4);
  for (const title of titles) assert.ok(first.includes(title), title);

  guide.API_GUIDE_TOPICS.forEach((topic, index) => {
    const html = render(topic.id);
    assert.match(html, new RegExp(`id="api-guide-tab-${topic.id}"[^>]*aria-selected="true"`), `${topic.id} selected`);
    assert.equal((html.match(/aria-selected="true"/g) ?? []).length, 1, `${topic.id} is the only selected card`);
    assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 1, "one detail pane");
    assert.match(html, new RegExp(`role="tabpanel"[^>]*aria-labelledby="api-guide-tab-title-${topic.id}"`));
    assert.ok(html.includes(`data-topic="${topic.id}"`));
    for (const [other, text] of Object.entries(marker)) {
      assert.equal(html.includes(text), other === topic.id, `${topic.id}: ${other} content`);
    }
    assert.ok(html.indexOf('role="tabpanel"') > html.lastIndexOf('role="tab"'), "the detail comes after the four cards");
    assert.equal(topic.number, index + 1);
  });

  assert.match(render("nope"), /id="api-guide-tab-http-methods"[^>]*aria-selected="true"/, "an unknown card falls back to the first");
});

test("gateway studio maps five named modules and six identity fields with complete explanations", () => {
  assert.deepEqual(gateway.GATEWAY_MODULES.map((module) => module.id), ["identity", "upstream", "traffic", "security", "review"]);
  assert.deepEqual(gateway.GATEWAY_MODULES.map((module) => module.number), [1, 2, 3, 4, 5]);
  assert.deepEqual(gateway.GATEWAY_MODULES.map((module) => module.label), [
    "Identidade & Nomenclatura da API", "Roteamento de Cluster & Resiliência",
    "Consumidores & Limites de Tráfego (Rate Limiting)", "Autenticação & Escopos de Acesso",
    "Ficha Técnica & Laudo de Homologação",
  ]);
  assert.deepEqual(gateway.GATEWAY_FIELDS.map((field) => field.label), ["Nome", "Descrição", "Escopo", "Fluxo", "Responsáveis", "Visibilidade"]);
  assert.equal(gateway.GATEWAY_FIELDS[0].badge, "Obrigatório");
  assert.match(gateway.GATEWAY_FIELDS[0].placeholder, /^[a-z0-9]+(-[a-z0-9]+)+$/);
  for (const field of gateway.GATEWAY_FIELDS) {
    assert.ok(field.whatIs && field.commonMistake && field.goldenRule && field.practice.length >= 2, field.id);
  }
});

test("sandbox name rule requires kebab-case, minimum length and a domain prefix", () => {
  assert.equal(gateway.validateGatewayName("").status, "empty");
  assert.equal(gateway.validateGatewayName("cb-checkout-pedidos").status, "ok");
  for (const prefix of ["core-", "logistica-", "vendas-"]) {
    assert.equal(gateway.validateGatewayName(`${prefix}cotacoes`).status, "ok", prefix);
  }
  const noPrefix = gateway.validateGatewayName("checkout-pedidos");
  assert.equal(noPrefix.status, "error");
  assert.match(noPrefix.messages.join(" "), /prefixo/);
  assert.match(gateway.validateGatewayName("CB-Checkout").messages.join(" "), /kebab-case/);
  assert.match(gateway.validateGatewayName("cb checkout").messages.join(" "), /kebab-case/);
  assert.match(gateway.validateGatewayName("cb_pedidos_x").messages.join(" "), /kebab-case/);
  assert.match(gateway.validateGatewayName("cb-a").messages.join(" "), /pelo menos 8/);
  assert.equal(gateway.validateGatewayName("cb-").status, "error");
  assert.equal(gateway.validateGatewayName("cb-pedidos-").status, "error");
});

test("sandbox description rule requires length and the maintaining Squad or Tribo", () => {
  assert.equal(gateway.validateGatewayDescription("   ").status, "empty");
  const short = gateway.validateGatewayDescription("Pedidos da squad");
  assert.equal(short.status, "warning");
  assert.match(short.messages.join(" "), /pelo menos 25/);
  const noOwner = gateway.validateGatewayDescription("Consulta e criação de pedidos do Checkout para o app.");
  assert.equal(noOwner.status, "warning");
  assert.match(noOwner.messages.join(" "), /Squad ou a Tribo/);
  assert.equal(gateway.validateGatewayDescription("Consulta de pedidos mantida pela Squad Checkout.").status, "ok");
  assert.equal(gateway.validateGatewayDescription("Consulta de pedidos mantida pela TRIBO de Pagamentos.").status, "ok");
  assert.equal(gateway.validateGatewayDescription("Pedidos mantidos pelo esquadrão squadron-x aqui").status, "warning");
});

test("sandbox scope and visibility warn about external or public exposure", () => {
  assert.equal(gateway.validateGatewayScope("", "").status, "empty");
  assert.equal(gateway.validateGatewayScope("Interno", "Catálogo interno").status, "ok");
  assert.equal(gateway.validateGatewayScope("Externo", "Catálogo interno").status, "warning");
  assert.match(gateway.validateGatewayScope("Externo", "").messages.join(" "), /revisão de segurança/);
  assert.equal(gateway.validateGatewayScope("Interno", "Pública").status, "warning");
  assert.equal(gateway.validateGatewayVisibility("", "").status, "empty");
  assert.equal(gateway.validateGatewayVisibility("Restrita aos responsáveis", "Interno").status, "ok");
  const publicVisibility = gateway.validateGatewayVisibility("Pública", "Externo");
  assert.equal(publicVisibility.status, "warning");
  assert.match(publicVisibility.messages.join(" "), /aprovação de segurança/);
  assert.match(gateway.validateGatewayVisibility("Pública", "Interno").messages.join(" "), /incompatíveis/);
});

const completeInfo = {
  name: "cb-checkout-pedidos",
  description: "Consulta de pedidos mantida pela Squad Checkout.",
  scope: "Interno",
  flow: "Proxy",
  group: "Pagamentos",
  squad: "squad-checkout",
  visibility: "Catálogo interno",
};
const completeDraft = {
  ...completeInfo,
  upstreamUrl: "http://ms-checkout-pedidos.checkout.svc.cluster.local:8080",
  timeoutMs: 3000,
  retryAttempts: 2,
  healthcheckPath: "/actuator/health",
  consumerApps: ["app-casas-bahia", "pdv-lojas", "checkout-web"],
  rateLimitRpm: 300,
  credentialType: "OAuth2 Bearer",
  scopes: ["read:pedidos", "write:pedidos"],
};

test("general info compliance reflects the six fields filled correctly", () => {
  assert.equal(gateway.evaluateGatewayInfo(gateway.EMPTY_GATEWAY_DRAFT).compliantCount, 0);
  assert.equal(gateway.evaluateGatewayInfo(completeInfo).compliantCount, 6);
  assert.equal(gateway.evaluateGatewayInfo({ ...completeInfo, group: "" }).compliantCount, 5);
  assert.equal(gateway.evaluateGatewayInfo({ ...completeInfo, scope: "Externo" }).compliantCount, 5);
  assert.equal(gateway.evaluateGatewayInfo({ ...completeInfo, visibility: "Pública" }).compliantCount, 4);
  assert.equal(gateway.evaluateGatewayInfo({ ...completeInfo, name: "Pedidos" }).compliantCount, 5);
});

test("upstream rule requires an internal cluster URL and blocks timeout above 5000 ms or more than 2 retries", () => {
  const base = completeDraft;
  assert.equal(gateway.validateGatewayUpstream({ ...base, upstreamUrl: "" }).status, "empty");
  assert.equal(gateway.validateGatewayUpstream(base).status, "ok");
  const external = gateway.validateGatewayUpstream({ ...base, upstreamUrl: "https://api.exemplo.com.br/pedidos" });
  assert.equal(external.status, "error");
  assert.match(external.messages.join(" "), /svc\.cluster\.local/);
  assert.equal(gateway.validateGatewayUpstream({ ...base, upstreamUrl: "http://10.0.0.5:8080" }).status, "error");
  const slow = gateway.validateGatewayUpstream({ ...base, timeoutMs: 4000 });
  assert.equal(slow.status, "warning");
  assert.match(slow.messages.join(" "), /3000/);
  assert.equal(gateway.validateGatewayUpstream({ ...base, timeoutMs: 5000 }).status, "warning");
  const blocked = gateway.validateGatewayUpstream({ ...base, timeoutMs: 5001 });
  assert.equal(blocked.status, "error");
  assert.match(blocked.messages.join(" "), /bloqueado.*5000/);
  assert.equal(gateway.validateGatewayUpstream({ ...base, timeoutMs: 30000 }).status, "error");
  assert.equal(gateway.validateGatewayUpstream({ ...base, timeoutMs: 0 }).status, "error");
  assert.equal(gateway.validateGatewayUpstream({ ...base, retryAttempts: 2 }).status, "ok");
  const retries = gateway.validateGatewayUpstream({ ...base, retryAttempts: 3 });
  assert.equal(retries.status, "error");
  assert.match(retries.messages.join(" "), /no máximo 2/);
  assert.equal(gateway.validateGatewayUpstream({ ...base, healthcheckPath: "" }).status, "warning");
  assert.equal(gateway.validateGatewayUpstream({ ...base, healthcheckPath: "actuator" }).status, "error");
});

test("app rule requires at least one consumer and a rate limit above zero", () => {
  assert.equal(gateway.validateGatewayApp([], 0).status, "empty");
  assert.equal(gateway.validateGatewayApp(["pdv-lojas"], 300).status, "ok");
  const noApp = gateway.validateGatewayApp([], 300);
  assert.equal(noApp.status, "error");
  assert.match(noApp.messages.join(" "), /pelo menos uma aplicação/);
  const noQuota = gateway.validateGatewayApp(["pdv-lojas"], 0);
  assert.equal(noQuota.status, "error");
  assert.match(noQuota.messages.join(" "), /maior que 0/);
  assert.equal(gateway.validateGatewayApp(["pdv-lojas"], -5).status, "error");
  assert.equal(gateway.validateGatewayApp(["pdv-lojas"], 20000).status, "warning");
});

test("credential rule rejects empty or insecure credentials and validates acao:recurso scopes", () => {
  assert.equal(gateway.validateGatewayCredential("", []).status, "empty");
  assert.match(gateway.validateGatewayCredential("", []).messages.join(" "), /Reprovada/);
  assert.equal(gateway.validateGatewayCredential("", ["read:pedidos"]).status, "error");
  const apiKey = gateway.validateGatewayCredential("API Key", ["read:pedidos"]);
  assert.equal(apiKey.status, "error");
  assert.match(apiKey.messages.join(" "), /insegura/);
  assert.equal(gateway.validateGatewayCredential("OAuth2 Bearer", ["read:pedidos", "write:pedidos"]).status, "ok");
  assert.equal(gateway.validateGatewayCredential("mTLS", ["read:frete-cotacoes"]).status, "ok");
  assert.equal(gateway.validateGatewayCredential("mTLS", []).status, "error");
  for (const invalid of ["pedidos", "*", "read:", ":pedidos", "Read:Pedidos", "read:pedidos:all", "read pedidos"]) {
    const result = gateway.validateGatewayCredential("OAuth2 Bearer", ["read:pedidos", invalid]);
    assert.equal(result.status, "error", invalid);
    assert.match(result.messages.join(" "), /acao:recurso/, invalid);
  }
});

test("global compliance is the weighted average of the four data steps", () => {
  const empty = gateway.evaluateGatewayDraft(gateway.EMPTY_GATEWAY_DRAFT);
  assert.equal(empty.percent, 0);
  assert.equal(empty.compliantCount, 0);
  assert.deepEqual(Object.values(empty.steps).map((step) => step.status), ["empty", "empty", "empty", "empty"]);
  assert.equal(Object.values(gateway.GATEWAY_STEP_WEIGHTS).reduce((total, weight) => total + weight, 0), 100);

  const full = gateway.evaluateGatewayDraft(completeDraft);
  assert.equal(full.percent, 100);
  assert.deepEqual(Object.values(full.steps).map((step) => step.status), ["ok", "ok", "ok", "ok"]);
  assert.equal(gateway.gatewayReviewStatus(full), "ok");

  const percent = (patch) => gateway.evaluateGatewayDraft({ ...completeDraft, ...patch }).percent;
  assert.equal(percent({ upstreamUrl: "" }), 75);
  assert.equal(percent({ timeoutMs: 4000 }), 88);
  assert.equal(percent({ timeoutMs: 9000 }), 75);
  assert.equal(percent({ consumerApps: [] }), 80);
  assert.equal(percent({ credentialType: "API Key" }), 80);
  assert.equal(percent({ group: "" }), 94);
  assert.equal(gateway.evaluateGatewayDraft({ ...gateway.EMPTY_GATEWAY_DRAFT, ...completeInfo }).percent, 35);
  assert.equal(gateway.evaluateGatewayDraft({ ...gateway.EMPTY_GATEWAY_DRAFT, name: completeInfo.name }).percent, 6);
  assert.equal(gateway.gatewayReviewStatus(gateway.evaluateGatewayDraft({ ...completeDraft, timeoutMs: 9000 })), "warning");
  assert.equal(gateway.gatewayReviewStatus(empty), "empty");
});

test("technical sheet lists every step with its seal and never invents missing data", () => {
  const sheet = gateway.buildGatewayTechSheet(completeDraft);
  for (const expected of [
    "Conformidade global: 100%", ...gateway.GATEWAY_MODULES.slice(0, 4).map((module) => `[${module.number}. ${module.label}] Conforme`),
    "Nome: cb-checkout-pedidos", "ms-checkout-pedidos.checkout.svc.cluster.local:8080", "Timeout: 3000 ms",
    "app-casas-bahia, pdv-lojas, checkout-web", "Cota: 300 RPM", "Tipo: OAuth2 Bearer", "read:pedidos, write:pedidos",
  ]) {
    assert.ok(sheet.includes(expected), expected);
  }
  const blank = gateway.buildGatewayTechSheet(gateway.EMPTY_GATEWAY_DRAFT);
  assert.match(blank, /Conformidade global: 0%/);
  assert.match(blank, /Nome: \(não informado\)/);
  assert.ok(blank.includes(`[4. ${gateway.GATEWAY_MODULES[3].label}] Pendente`));
});

test("wizard guides explain all five steps", () => {
  assert.deepEqual(gateway.GATEWAY_STEP_GUIDES.map((guide) => guide.stepId), [1, 2, 3, 4, 5]);
  const byStep = Object.fromEntries(gateway.GATEWAY_STEP_GUIDES.map((guide) => [guide.stepId, JSON.stringify(guide)]));
  assert.match(byStep[2], /svc\.cluster\.local/);
  assert.match(byStep[2], /3000/);
  assert.match(byStep[2], /retry/i);
  assert.match(byStep[3], /RPM/);
  assert.match(byStep[4], /Client ID/);
  assert.match(byStep[4], /Bearer/);
  assert.match(byStep[4], /mTLS/);
  assert.match(byStep[5], /Ficha técnica/);
  for (const guide of gateway.GATEWAY_STEP_GUIDES) {
    assert.ok(guide.topics.length >= 3 && guide.commonMistake && guide.goldenRule && guide.example, String(guide.stepId));
  }
});

test("gateway studio renders five navigable module cards and study content", () => {
  const html = renderToStaticMarkup(createElement(interpretationGuide.InternalGovernanceGuide));
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.equal((html.match(/class="gateway-module-card(?: gateway-module-card--active)?"/g) ?? []).length, 5);
  for (const module of gateway.GATEWAY_MODULES) assert.ok(html.includes(module.label.replaceAll("&", "&amp;")), module.id);
  assert.match(html, /Estúdio de Configuração de Gateway/);
  assert.match(html, /Por que essa regra existe\?/);
  assert.match(html, /Risco em produção se ignorar/);
  assert.match(html, /Padrão recomendado pela engenharia/);
  assert.match(html, /Próximo módulo →/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>← Módulo anterior/);
  assert.doesNotMatch(html, /gateway-mock|Breadcrumbs/);
});

test("traffic burst enforces the per-second token bucket and accounts for every request", () => {
  const config = { rateLimitRpm: 300, timeoutMs: 3000, retryAttempts: 1, burstSize: 200, upstreamFailureRate: 0 };
  const result = traffic.simulateTrafficBurst(config);
  assert.equal(result.totalRequests, 200);
  assert.equal(result.successfulRequests, 5);
  assert.equal(result.throttledRequests, 195);
  assert.equal(result.circuitBrokenRequests, 0);
  assert.deepEqual(result.timeline, [{ second: 1, success: 5, throttled: 195, error: 0 }]);
  assert.equal(traffic.TRAFFIC_RETRY_AFTER_SECONDS, 1);
  assert.ok(result.avgLatencyMs > 0 && result.p95LatencyMs >= 1 && result.durationMs >= result.p95LatencyMs);
  assert.deepEqual(result, traffic.simulateTrafficBurst(config));
});

test("traffic over a simulated minute refills quota, including fractional tokens", () => {
  const base = { rateLimitRpm: 60, timeoutMs: 3000, retryAttempts: 0, burstSize: 300, upstreamFailureRate: 0, durationSeconds: 60 };
  const result = traffic.simulateTrafficBurst(base);
  assert.equal(result.successfulRequests, 60);
  assert.equal(result.throttledRequests, 240);
  assert.equal(result.timeline.length, 60);
  assert.ok(result.timeline.every((point, index) => point.second === index + 1 && point.success === 1 && point.throttled === 4));
  const low = traffic.simulateTrafficBurst({ ...base, rateLimitRpm: 30, burstSize: 60 });
  assert.equal(low.successfulRequests, 30);
  assert.equal(low.throttledRequests, 30);
  assert.equal(low.successfulRequests + low.throttledRequests + low.circuitBrokenRequests, low.totalRequests);
  const fractional = traffic.simulateTrafficBurst({ ...base, rateLimitRpm: 90 });
  assert.equal(fractional.successfulRequests, 90);
  assert.equal(fractional.throttledRequests, 210);
});

test("traffic circuit opens after six consecutive timeouts and retry attempts change latency", () => {
  const base = { rateLimitRpm: 600, timeoutMs: 1000, retryAttempts: 0, burstSize: 10, upstreamFailureRate: 1 };
  const withoutRetry = traffic.simulateTrafficBurst(base);
  assert.equal(withoutRetry.circuitBrokenRequests, 10);
  assert.equal(withoutRetry.upstreamTimeoutRequests, 6);
  assert.equal(withoutRetry.circuitOpenRequests, 4);
  assert.equal(withoutRetry.avgLatencyMs, 600);
  assert.equal(withoutRetry.p95LatencyMs, 1000);
  assert.equal(withoutRetry.durationMs, 1000);
  const withRetry = traffic.simulateTrafficBurst({ ...base, retryAttempts: 2 });
  assert.equal(withRetry.circuitBrokenRequests, 10);
  assert.equal(withRetry.upstreamTimeoutRequests, 2);
  assert.equal(withRetry.circuitOpenRequests, 8);
  assert.equal(withRetry.avgLatencyMs, 601);
  assert.equal(withRetry.p95LatencyMs, 3000);
  assert.equal(withRetry.durationMs, 3000);
  const fastTimeout = traffic.simulateTrafficBurst({ ...base, timeoutMs: 1, upstreamFailureRate: 0 });
  assert.equal(fastTimeout.successfulRequests, 0);
  assert.equal(fastTimeout.circuitBrokenRequests, 10);
});

test("traffic simulation validates inputs and renders accessible lab controls", () => {
  const base = { rateLimitRpm: 300, timeoutMs: 3000, retryAttempts: 1, burstSize: 60, upstreamFailureRate: 0 };
  for (const patch of [{ rateLimitRpm: 0 }, { rateLimitRpm: 1.5 }, { timeoutMs: NaN }, { retryAttempts: 3 }, { burstSize: 0 }, { upstreamFailureRate: -1 }, { upstreamFailureRate: 2 }, { durationSeconds: 61 }]) {
    assert.throws(() => traffic.simulateTrafficBurst({ ...base, ...patch }), RangeError);
  }
  const html = renderToStaticMarkup(createElement(trafficLab.default, { draft: gateway.EMPTY_GATEWAY_DRAFT }));
  assert.match(html, /Laboratório de Teste de Carga/);
  assert.match(html, /Rajada Moderada \(60 req\/min\)/);
  assert.match(html, /Black Friday Extrema \(1200 req\/min\)/);
  assert.match(html, /Upstream Instável/);
  assert.match(html, /disabled=""[^>]*>Disparar Teste de Carga/);
});

test("approval inbox requests are consistent with the governance rules", () => {
  const requests = approval.API_REGISTRATION_REQUESTS;
  assert.equal(requests.length, 12);
  assert.equal(new Set(requests.map((request) => request.id)).size, requests.length);
  assert.deepEqual(requests.slice(0, 4).map((request) => request.id), ["REQ-CB-301", "REQ-CB-302", "REQ-CB-303", "REQ-CB-304"]);
  assert.deepEqual(requests.slice(0, 4).map((request) => request.expectedVerdict), ["REJECT", "APPROVE", "REJECT", "REJECT"]);
  for (const request of requests) {
    assert.equal(approval.expectedVerdictFor(request), request.expectedVerdict, request.id);
    const violations = approval.findRequestViolations(request);
    assert.equal(violations.length === 0, request.expectedVerdict === "APPROVE", request.id);
    assert.equal(request.violationNotes.length === 0, request.expectedVerdict === "APPROVE", request.id);
    assert.ok(request.reviewGuidance && request.requester.includes("@") && request.submissionDate);
  }
  const [marketplace, checkout, freight, cards] = requests;
  assert.equal(marketplace.draft.name, "mktplace_sellers");
  assert.match(approval.findRequestViolations(marketplace).join(" "), /name:.*kebab-case/);
  assert.match(approval.findRequestViolations(marketplace).join(" "), /description:.*Squad ou a Tribo/);
  assert.equal(checkout.draft.name, "cb-checkout-autorizacao");
  assert.equal(checkout.upstreamConfig.timeoutMs, 3000);
  assert.equal(checkout.credentialType, "OAuth2 Bearer");
  assert.equal(freight.draft.scope, "Externo");
  assert.equal(freight.draft.visibility, "Pública");
  assert.equal(freight.upstreamConfig.timeoutMs, 30000);
  assert.match(approval.findRequestViolations(freight).join(" "), /timeout/);
  assert.equal(cards.credentialType, "Nenhuma (Inseguro)");
  assert.deepEqual(approval.findRequestViolations(cards), ["credential: toda API exige autenticação do consumidor."]);
});

test("daily approval priorities are deterministic, UTC-based, unique and cover the catalog", () => {
  const seen = new Set();
  const counts = new Set();
  for (let day = 0; day < 120; day++) {
    const date = new Date(Date.UTC(2026, 10, 1 + day));
    const result = approval.getDailyApprovalRequests(date);
    counts.add(result.length);
    assert.ok(result.length >= 1 && result.length <= 3);
    assert.equal(new Set(result.map((item) => item.id)).size, result.length);
    assert.deepEqual(result.map((item) => item.id), approval.getDailyApprovalRequests(new Date(date.getTime() + 86399000)).map((item) => item.id));
    result.forEach((item) => seen.add(item.id));
  }
  assert.deepEqual(counts, new Set([1, 2, 3]));
  assert.equal(seen.size, approval.API_REGISTRATION_REQUESTS.length);
});

test("approval checks calculate upstream, consumer and credential violations", () => {
  const request = approval.API_REGISTRATION_REQUESTS.find((item) => item.id === "REQ-CB-302");
  assert.ok(request.draft.healthcheckPath && request.draft.scopes.length && request.draft.consumerApps.length);
  assert.match(approval.findRequestViolations({ ...request, upstreamConfig: { ...request.upstreamConfig, url: "https://example.test" } }).join(" "), /cluster\.local/);
  assert.match(approval.findRequestViolations({ ...request, upstreamConfig: { ...request.upstreamConfig, retryAttempts: 3 } }).join(" "), /retry/);
  assert.match(approval.findRequestViolations({ ...request, draft: { ...request.draft, consumerApps: [] } }).join(" "), /aplicação/);
  assert.match(approval.findRequestViolations({ ...request, draft: { ...request.draft, scopes: ["pedidos"] } }).join(" "), /acao:recurso/);
});

test("approval decisions are judged against the expected verdict", () => {
  const [marketplace, checkout] = approval.API_REGISTRATION_REQUESTS;
  const rightReject = approval.evaluateApprovalDecision(marketplace, "REJECT");
  assert.equal(rightReject.correct, true);
  assert.equal(rightReject.status, "CHANGES_REQUESTED");
  assert.deepEqual(rightReject.details, marketplace.violationNotes);
  const rightApprove = approval.evaluateApprovalDecision(checkout, "APPROVE");
  assert.equal(rightApprove.correct, true);
  assert.equal(rightApprove.status, "APPROVED");
  const wrongApprove = approval.evaluateApprovalDecision(marketplace, "APPROVE");
  assert.equal(wrongApprove.correct, false);
  assert.equal(wrongApprove.status, "PENDING");
  assert.match(wrongApprove.title, /risco/);
  assert.deepEqual(wrongApprove.details, marketplace.violationNotes);
  const wrongReject = approval.evaluateApprovalDecision(checkout, "REJECT");
  assert.equal(wrongReject.correct, false);
  assert.equal(wrongReject.status, "PENDING");
  assert.match(wrongReject.message, /Reprovar sem uma infração/);
  assert.equal(approval.APPROVAL_STATUS_LABELS.CHANGES_REQUESTED, "Ajustes Solicitados");
});

test("formal approval drafts include the approved gateway details and a usable playbook link", () => {
  for (const request of approval.API_REGISTRATION_REQUESTS.filter((item) => item.expectedVerdict === "APPROVE")) {
    const text = approval.buildGovernanceFeedbackDraft(request, "APPROVE", [], "https://devlife.example.test");
    for (const field of [request.id, request.squadName, request.submissionDate, request.draft.name, request.upstreamConfig.url, `${request.draft.rateLimitRpm} RPM`, request.credentialType]) {
      assert.ok(text.includes(field), `${request.id}: ${field}`);
    }
    assert.match(text, /API Homologada para o Gateway/);
    assert.match(text, /https:\/\/devlife\.example\.test\/playbook#gateway-governanca/);
    assert.match(text, /exercício/);
  }
});

test("rejection drafts preserve auditor notes, include calculated violations and actionable corrections", () => {
  for (const request of approval.API_REGISTRATION_REQUESTS.filter((item) => item.expectedVerdict === "REJECT")) {
    const text = approval.buildGovernanceFeedbackDraft(request, "REJECT", ["Observação do auditor"]);
    for (const field of [request.id, request.squadName, request.submissionDate, "Observação do auditor", request.reviewGuidance]) {
      assert.ok(text.includes(field), `${request.id}: ${field}`);
    }
    for (const violation of approval.findRequestViolations(request)) assert.ok(text.includes(violation), violation);
    assert.match(text, /1\. Resumo do chamado[\s\S]*2\. Apontamentos críticos[\s\S]*3\. Passo a passo para correção[\s\S]*4\. Referência técnica/);
    assert.match(text, /\/playbook#gateway-governanca/);
    assert.match(text, /submeta a solicitação novamente/);
  }
  const freight = approval.API_REGISTRATION_REQUESTS.find((item) => item.id === "REQ-CB-303");
  const text = approval.buildGovernanceFeedbackDraft(freight, "REJECT", []);
  assert.match(text, /30000 ms; máximo 5000 ms/);
  assert.match(text, /OAuth2 Bearer ou mTLS/);
  assert.match(text, /revisão de segurança/);
  const marketplace = approval.API_REGISTRATION_REQUESTS[0];
  assert.match(approval.buildGovernanceFeedbackDraft(marketplace, "REJECT", []), /kebab-case/);
});

test("formal feedback appears only for resolved decisions and restores stored auditor notes", () => {
  storage.clear();
  let html = renderToStaticMarkup(createElement(approvalInbox.default));
  assert.doesNotMatch(html, /Visualizar Devolutiva Formal da Governança/);
  approval.saveStoredApprovalDecision({
    requestId: "REQ-CB-301",
    status: "CHANGES_REQUESTED",
    decidedAt: "2026-11-20T10:00:00.000Z",
    auditorNotes: ["Nota persistida da auditoria"],
  });
  html = renderToStaticMarkup(createElement(approvalInbox.default));
  assert.match(html, /Copiar Minuta de Resposta para a Squad/);
  assert.match(html, /Exportar minuta/);
  assert.match(html, /Visualizar Devolutiva Formal da Governança/);
  assert.match(html, /Ajustes necessários/);
  assert.match(html, /Nota persistida da auditoria/);
  storage.clear();
});

const decisionFor = (id, overrides = {}) => {
  const request = approval.API_REGISTRATION_REQUESTS.find((item) => item.id === id);
  return {
    requestId: id,
    status: request.expectedVerdict === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED",
    decidedAt: "2026-11-20T10:00:00.000Z",
    auditorNotes: ["nota"],
    ...overrides,
  };
};

function silenceConsoleError(run) {
  const original = console.error;
  const calls = [];
  console.error = (...args) => calls.push(args);
  try {
    run();
  } finally {
    console.error = original;
  }
  return calls;
}

test("inbox decisions persist, restore and clear using the governance inbox key", () => {
  storage.clear();
  assert.equal(approval.GOVERNANCE_INBOX_STORAGE_KEY, "devlife.governance_inbox.v1");
  assert.deepEqual(approval.loadStoredApprovalDecisions(), {});
  assert.deepEqual(approval.getGovernanceInboxSummary(), { resolvedCount: 0, totalCount: 12, accuracyPercent: 0 });

  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302"));
  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-301", { attempts: 3 }));
  const loaded = approval.loadStoredApprovalDecisions();
  assert.deepEqual(Object.keys(loaded).sort(), ["REQ-CB-301", "REQ-CB-302"]);
  assert.equal(loaded["REQ-CB-302"].status, "APPROVED");
  assert.equal(loaded["REQ-CB-301"].status, "CHANGES_REQUESTED");
  assert.equal(loaded["REQ-CB-302"].decidedAt, "2026-11-20T10:00:00.000Z");
  assert.ok(storage.has("devlife.governance_inbox.v1"));

  // 2 resolved requests in 1 + 3 decisions: 2 correct out of 4 decisions.
  assert.deepEqual(approval.getGovernanceInboxSummary(), { resolvedCount: 2, totalCount: 12, accuracyPercent: 50 });

  approval.removeStoredApprovalDecision("REQ-CB-301");
  assert.deepEqual(Object.keys(approval.loadStoredApprovalDecisions()), ["REQ-CB-302"]);

  approval.clearStoredApprovalDecisions();
  assert.deepEqual(approval.loadStoredApprovalDecisions(), {});
  assert.equal(storage.has("devlife.governance_inbox.v1"), false);
  assert.equal(approval.getGovernanceInboxSummary().accuracyPercent, 0);
});

test("stored inbox decisions are validated: unknown, inconsistent or damaged data is ignored", () => {
  storage.clear();
  assert.throws(() => approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { requestId: "REQ-CB-999" })));
  storage.set(
    "devlife.governance_inbox.v1",
    JSON.stringify({
      "REQ-CB-301": decisionFor("REQ-CB-301", { status: "APPROVED" }),
      "REQ-CB-302": decisionFor("REQ-CB-302", { decidedAt: "not a date" }),
      "REQ-CB-303": decisionFor("REQ-CB-303", { attempts: 0, auditorNotes: ["ok", 7] }),
      "REQ-CB-999": decisionFor("REQ-CB-304"),
      "REQ-CB-304": null,
    }),
  );
  const loaded = approval.loadStoredApprovalDecisions();
  assert.deepEqual(Object.keys(loaded), ["REQ-CB-303"]);
  assert.equal(loaded["REQ-CB-303"].attempts, 1);
  assert.deepEqual(loaded["REQ-CB-303"].auditorNotes, ["ok"]);

  const logged = silenceConsoleError(() => {
    storage.set("devlife.governance_inbox.v1", "{not json");
    assert.deepEqual(approval.loadStoredApprovalDecisions(), {});
  });
  assert.equal(logged.length, 1);
  storage.set("devlife.governance_inbox.v1", "[]");
  assert.deepEqual(approval.loadStoredApprovalDecisions(), {});
  storage.clear();
});

test("successful OpenAPI audits persist per contract for the manager metrics", () => {
  storage.clear();
  assert.equal(governance.GOVERNANCE_AUDITS_STORAGE_KEY, "devlife.governance_audits.v1");
  assert.deepEqual(governance.getAuditedContractsSummary(), { auditedCount: 0, totalCount: 8 });
  governance.recordSuccessfulAudit("checkout", 2, new Date("2026-11-26T15:00:00Z"));
  governance.recordSuccessfulAudit("checkout", 1, new Date("2026-11-26T16:00:00Z"));
  governance.recordSuccessfulAudit("lojas");
  assert.deepEqual(governance.getAuditedContractsSummary(), { auditedCount: 2, totalCount: 8 });
  assert.equal(governance.loadAuditedContracts().checkout.auditedAt, "2026-11-26T16:00:00.000Z");
  assert.throws(() => governance.recordSuccessfulAudit("inexistente"));
  storage.set("devlife.governance_audits.v1", JSON.stringify({ checkout: { auditedAt: "x" }, frete: { auditedAt: "2026-11-26T10:00:00Z" } }));
  assert.deepEqual(Object.keys(governance.loadAuditedContracts()), ["frete"]);
  storage.clear();
});

const reportModules = (overrides = {}) =>
  playbook.PLAYBOOK_CHAPTERS.map((chapter, index) => ({
    id: chapter.moduleId,
    title: chapter.title,
    completed: index === 0 ? 4 : index === 1 ? 1 : 0,
    total: index === 0 ? 4 : 5,
    percent: index === 0 ? 100 : index === 1 ? 20 : 0,
    ...(overrides[chapter.moduleId] ?? {}),
  }));

const reportTrail = () => ({
  progressPercent: 33.3,
  completedLessons: 5,
  totalLessons: 15,
  completedModules: 1,
  totalModules: 3,
  exerciseMasteryPercent: 80,
  modules: reportModules(),
});

const feedbackEntry = (id, updatedAt) => ({
  id, studentId: "u1", managerId: "m1", managerName: "Gestora", goal: `Meta ${id}`, notes: "", studentReply: "",
  studentAckAt: null, sprintTag: "", feedbackType: "MENTORSHIP", status: "ACTIVE", alignmentStatus: "NOVO",
  createdAt: updatedAt, updatedAt,
});

test("report helpers format study time and summarize unlocked Playbook chapters", () => {
  assert.equal(report.formatStudyDuration(0), "0 min");
  assert.equal(report.formatStudyDuration(45), "45 s");
  assert.equal(report.formatStudyDuration(600), "10 min");
  assert.equal(report.formatStudyDuration(3600), "1 h");
  assert.equal(report.formatStudyDuration(5400), "1 h 30 min");
  const summary = report.summarizePlaybook(reportModules());
  assert.deepEqual(summary, { unlockedCount: 3, completedCount: 1, totalChapters: playbook.PLAYBOOK_CHAPTERS.length + 1 });
  assert.deepEqual(report.summarizePlaybook([]), { unlockedCount: 1, completedCount: 0, totalChapters: playbook.PLAYBOOK_CHAPTERS.length + 1 });
  assert.equal(report.summarizePlaybook([{ id: "unknown-module", title: "x", completed: 3, total: 3, percent: 100 }]).unlockedCount, 1);
});

test("executive report gathers the signed-in user's trail, study time, War Room, governance and 1:1 history", async () => {
  storage.clear();
  const now = new Date("2026-11-26T15:00:00Z");
  incidents.recordIncidentDiagnosis("inc-cb-101", "a");
  incidents.recordIncidentDiagnosis("inc-cb-102", "b");
  incidents.recordDailyIncident(incidents.getDailyIncidentScenario(new Date("2026-11-25T12:00:00Z")).id, new Date("2026-11-25T12:00:00Z"));
  incidents.recordDailyIncident(incidents.getDailyIncidentScenario(now).id, now);
  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { attempts: 2 }));
  governance.recordSuccessfulAudit("checkout", 1, now);

  const history = [feedbackEntry("old", "2026-11-01T10:00:00Z"), feedbackEntry("new", "2026-11-20T10:00:00Z")];
  const data = await report.buildExecutiveReportData("u1", {
    currentUserId: "u1",
    collaboratorName: "Ana Souza",
    collaboratorEmail: "ana@example.com",
    courseTitle: "Java SE",
    trail: reportTrail(),
    feedbackHistory: history,
    now,
    fetchFocusSeconds: async () => 5400,
  });

  assert.equal(data.isOwnData, true);
  assert.equal(data.generatedAt, "2026-11-26T15:00:00.000Z");
  assert.deepEqual(data.collaborator, { name: "Ana Souza", email: "ana@example.com", jobTitle: "Aprendiz Assist Administrativo", department: "Plataforma Core / Tecnologia" });
  assert.equal(data.trail.completedLessons, 5);
  assert.deepEqual(data.studyTime.data, { seconds: 5400, label: "1 h 30 min" });
  assert.equal(data.playbook.unlockedCount, 3);
  assert.deepEqual(data.incidents.data, { resolvedCount: 1, totalCount: 32, streak: 2, firstAttemptAccuracyPercent: 50 });
  assert.deepEqual(data.governance.data, { inboxResolved: 1, inboxTotal: 12, auditedContracts: 1, totalContracts: 8, accuracyPercent: 50, auditAccuracyPercent: 100, activities: { lintedCount: 0, reportsCount: 0, modulesCompleted: 0, sheet: false, stress: false, circuit: false } });
  assert.deepEqual(data.feedback.entries.map((entry) => entry.id), ["new", "old"]);
  assert.equal(data.feedback.totalCount, 2);
  assert.equal(data.feedback.unavailableReason, null);
  storage.clear();
});

test("executive report reads another collaborator's governance from the server and survives failing sources", async () => {
  storage.clear();
  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302"));
  let focusCalls = 0;
  const requested = [];
  const asked = [];
  const serverMetrics = {
    inbox: { resolvedCount: 3, totalCount: 4, accuracyPercent: 75 },
    audits: { auditedCount: 2, totalCount: 4 },
    incidents: { resolvedCount: 5, totalCount: 12, streak: { currentStreak: 4, lastDateUtc: "2026-11-25" } },
    source: "server",
  };
  const many = Array.from({ length: 9 }, (_, index) => feedbackEntry(`f${index}`, `2026-11-${String(index + 1).padStart(2, "0")}T10:00:00Z`));
  const data = await report.buildExecutiveReportData("collaborator", {
    currentUserId: "manager",
    collaboratorName: "Beto Lima",
    courseTitle: "Java SE",
    trail: reportTrail(),
    fetchFocusSeconds: async () => { focusCalls += 1; return 1; },
    fetchFeedbackHistory: async (userId) => { requested.push(userId); return many; },
    fetchGovernanceMetrics: async (userId, isOwn) => { asked.push([userId, isOwn]); return serverMetrics; },
    now: new Date("2026-11-26T15:00:00Z"),
  });
  assert.equal(data.isOwnData, false);
  assert.equal(focusCalls, 0);
  assert.deepEqual(requested, ["collaborator"]);
  assert.deepEqual(asked, [["collaborator", false]]);
  assert.equal(data.studyTime.available, false);
  assert.match(data.studyTime.note, /próprio colaborador/);
  assert.deepEqual(data.governance.data, { inboxResolved: 3, inboxTotal: 4, auditedContracts: 2, totalContracts: 4, accuracyPercent: 75, auditAccuracyPercent: null, activities: null });
  // The streak is the server's (it ends yesterday, so it is still alive): no more "unavailable" for leadership.
  assert.deepEqual(data.incidents.data, { resolvedCount: 5, totalCount: 12, streak: 4, firstAttemptAccuracyPercent: null });
  assert.equal(data.incidents.note, null);
  assert.equal(data.collaborator.email, null);
  assert.equal(data.playbook.unlockedCount, 3);
  assert.equal(data.feedback.entries.length, report.REPORT_FEEDBACK_LIMIT);
  assert.equal(data.feedback.totalCount, 9);
  assert.equal(data.feedback.entries[0].id, "f8");

  const logged = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logged.push(args);
  try {
    const failing = await report.buildExecutiveReportData("collaborator", {
      currentUserId: "manager",
      collaboratorName: "Beto",
      courseTitle: "Java SE",
      trail: reportTrail(),
      fetchFeedbackHistory: async () => { throw new Error("offline"); },
      fetchGovernanceMetrics: async () => { throw new Error("offline"); },
    });
    assert.equal(failing.governance.available, false);
    assert.equal(failing.incidents.available, false);
    assert.match(failing.governance.note, /não puderam ser carregadas/);
    assert.match(failing.feedback.unavailableReason, /mural/);

    const ownFailing = await report.buildExecutiveReportData("u1", {
      currentUserId: "u1",
      collaboratorName: "Ana",
      courseTitle: "Java SE",
      trail: reportTrail(),
      fetchFocusSeconds: async () => { throw new Error("offline"); },
      fetchFeedbackHistory: async () => [],
      fetchGovernanceMetrics: async () => serverMetrics,
    });
    assert.equal(ownFailing.studyTime.available, false);
    assert.match(ownFailing.studyTime.note, /tempo líquido/);
    assert.equal(ownFailing.governance.available, true);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(logged.length, 3);

  // A run that ended before yesterday is over, and a person who never resolved a daily incident has none.
  for (const [streak, expected] of [[{ currentStreak: 4, lastDateUtc: "2026-11-24" }, 0], [null, 0], [{ currentStreak: 6, lastDateUtc: "2026-11-26" }, 6]]) {
    const result = await report.buildExecutiveReportData("collaborator", {
      currentUserId: "manager",
      collaboratorName: "Beto",
      courseTitle: "Java SE",
      trail: reportTrail(),
      feedbackHistory: [],
      now: new Date("2026-11-26T15:00:00Z"),
      fetchGovernanceMetrics: async () => ({ ...serverMetrics, incidents: { ...serverMetrics.incidents, streak } }),
    });
    assert.equal(result.incidents.data.streak, expected);
  }
  storage.clear();
});

// The same rule as GovernanceStore.join: runs that overlap or touch are one run; runs that are apart, the later one wins.
function joinStreaks(stored, incoming) {
  if (!stored) return { ...incoming };
  const day = (iso, plus) => new Date(Date.parse(`${iso}T00:00:00Z`) + plus * 86_400_000).toISOString().slice(0, 10);
  const startOf = (run) => day(run.lastDateUtc, -(run.currentStreak - 1));
  const together = startOf(incoming) <= day(stored.lastDateUtc, 1) && startOf(stored) <= day(incoming.lastDateUtc, 1);
  if (together) {
    const start = startOf(stored) < startOf(incoming) ? startOf(stored) : startOf(incoming);
    const end = stored.lastDateUtc > incoming.lastDateUtc ? stored.lastDateUtc : incoming.lastDateUtc;
    return { currentStreak: (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1, lastDateUtc: end };
  }
  return incoming.lastDateUtc > stored.lastDateUtc ? { ...incoming } : { ...stored };
}

// A stand-in for the bridge with the same rules as GovernanceStore: per user a record is replaced only by a copy that
// is not older, "remove" deletes the copies that existed at that moment and leaves a tombstone (an older copy sent
// later is ignored), the streak is replaced only by one that ends later, and every answer is what the bridge holds.
function fakeBridge() {
  const keys = { inbox: "requestId", incidents: "incidentId", audits: "contractId", activities: "id" };
  const moments = { inbox: "decidedAt", incidents: "resolvedAt", audits: "auditedAt", activities: "observedAt" };
  const fields = { inbox: "decisions", incidents: "resolutions", audits: "audits", activities: "activities" };
  const data = { inbox: new Map(), incidents: new Map(), audits: new Map(), activities: new Map() };
  const tombstones = { inbox: new Map(), incidents: new Map(), audits: new Map(), activities: new Map() };
  const calls = [];
  const state = { offline: false, streak: null };
  const reply = (channel) => ({
    records: structuredClone([...data[channel].values()]),
    removed: [...tombstones[channel].entries()].map(([id, removedAt]) => ({ id, removedAt })),
    payload: channel === "incidents" ? { streak: structuredClone(state.streak) } : {},
  });
  return {
    data,
    tombstones,
    calls,
    state,
    transport: {
      async push(channel, records, removed, extra) {
        calls.push({ channel, records: structuredClone(records), removed: structuredClone(removed), extra: structuredClone(extra) });
        if (state.offline) throw new Error("offline");
        for (const { id, removedAt } of removed) {
          const row = data[channel].get(id);
          if (row && Date.parse(row[moments[channel]]) <= Date.parse(removedAt)) data[channel].delete(id);
          const known = tombstones[channel].get(id);
          if (!known || Date.parse(removedAt) > Date.parse(known)) tombstones[channel].set(id, removedAt);
        }
        for (const record of records) {
          const cleared = tombstones[channel].get(record[keys[channel]]);
          if (cleared && Date.parse(record[moments[channel]]) <= Date.parse(cleared)) continue;
          const current = data[channel].get(record[keys[channel]]);
          if (!current || Date.parse(record[moments[channel]]) >= Date.parse(current[moments[channel]])) {
            data[channel].set(record[keys[channel]], structuredClone(record));
          }
        }
        const streak = extra?.streak;
        if (streak) state.streak = joinStreaks(state.streak, streak);
        return reply(channel);
      },
      async pull(channel) {
        if (state.offline) throw new Error("offline");
        return reply(channel);
      },
    },
  };
}

test("engineering activities count only observed milestones and survive synchronization", async () => {
  storage.clear();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    const contract = governance.API_GOVERNANCE_CONTRACTS[0].id;
    const request = approval.API_REGISTRATION_REQUESTS[0].id;
    activities.recordEngineeringActivities([`lint.${contract}`, `report.${request}`, "module.1", "module.2", "module.3", "module.4", "studio.sheet"]);
    await activities.syncEngineeringActivities();
    assert.deepEqual(activities.summarizeEngineeringActivities(await activities.fetchEngineeringActivitiesFor("me")), {
      lintedCount: 1, reportsCount: 1, modulesCompleted: 4, sheet: true, stress: false, circuit: false,
    });
    activities.recordEngineeringActivities(["studio.stress", "studio.circuit", "studio.review"]);
    await activities.syncEngineeringActivities();
    storage.clear();
    await activities.syncEngineeringActivities();
    const summary = activities.summarizeEngineeringActivities(activities.readEngineeringActivities());
    assert.equal(summary.modulesCompleted, 5);
    assert.equal(summary.circuit, true);
    assert.throws(() => activities.recordEngineeringActivities(["invalid"]));
    storage.set(activities.ENGINEERING_ACTIVITY_KEY, "{bad");
    assert.throws(() => activities.readEngineeringActivities());
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
  }
});

test("first-attempt incident accuracy keeps the first result after subsequent retries", () => {
  storage.clear();
  incidents.refreshIncidentResolutions();
  const [first, second] = incidents.getIncidentScenarios();
  const option = (scenario, correct) => scenario.options.find((item) => item.isRootCause === correct).id;
  incidents.recordIncidentDiagnosis(first.id, option(first, false));
  incidents.recordIncidentDiagnosis(first.id, option(first, true));
  incidents.recordIncidentDiagnosis(second.id, option(second, true));
  incidents.recordIncidentDiagnosis(second.id, option(second, false));
  assert.equal(metrics.readLocalGovernanceMetrics().incidents.firstAttemptAccuracyPercent, 50);
  storage.clear();
  incidents.refreshIncidentResolutions();
});

test("legacy incident records without an attempts count are not presented as first-attempt evidence", () => {
  const [scenario] = incidents.getIncidentScenarios();
  const records = incidents.incidentResolutionsFromList([{
    incidentId: scenario.id, selectedOption: scenario.options[0].id, isCorrect: true,
    resolvedAt: "2026-11-26T10:00:00Z",
  }]);
  assert.equal(records[scenario.id].attemptsKnown, false);
  assert.equal(records[scenario.id].attempts, 1);
});

test("leadership never reads the current browser's engineering activity for another user", async () => {
  storage.clear();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    const id = `lint.${governance.API_GOVERNANCE_CONTRACTS[0].id}`;
    storage.set(activities.ENGINEERING_ACTIVITY_KEY, JSON.stringify([{ id, observedAt: new Date().toISOString() }]));
    assert.equal((await metrics.loadGovernanceMetrics("another-user", false)).activities.lintedCount, 0);
    assert.equal((await metrics.loadGovernanceMetrics("self", true)).activities.lintedCount, 1);
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
  }
});

test("governance sync helpers: newest copy wins and removals wait until they are delivered", () => {
  storage.clear();
  const at = (iso) => ({ at: iso });
  assert.equal(sync.newerOf(undefined, at("2026-11-26T10:00:00Z"), (r) => r.at).at, "2026-11-26T10:00:00Z");
  const local = at("2026-11-26T12:00:00Z");
  assert.equal(sync.newerOf(local, at("2026-11-26T11:00:00Z"), (r) => r.at), local);
  assert.equal(sync.newerOf(local, at("2026-11-26T13:00:00Z"), (r) => r.at).at, "2026-11-26T13:00:00Z");
  assert.equal(sync.newerOf(local, at("2026-11-26T12:00:00Z"), (r) => r.at), local);

  assert.deepEqual(sync.getPendingRemovals("inbox"), []);
  sync.queueRemovals("inbox", ["REQ-CB-301", "REQ-CB-302"], new Date("2026-11-26T10:00:00Z"));
  sync.queueRemovals("inbox", ["REQ-CB-302", "REQ-CB-303"], new Date("2026-11-26T11:00:00Z"));
  sync.queueRemovals("audits", ["checkout"], new Date("2026-11-26T12:00:00Z"));
  const idsOf = (channel) => sync.getPendingRemovals(channel).map((entry) => entry.id).sort();
  assert.deepEqual(idsOf("inbox"), ["REQ-CB-301", "REQ-CB-302", "REQ-CB-303"]);
  // Clearing again keeps the later moment: it is the one that says which copies the removal covers.
  assert.equal(sync.getPendingRemovals("inbox").find((entry) => entry.id === "REQ-CB-302").removedAt, "2026-11-26T11:00:00.000Z");
  assert.equal(sync.getPendingRemovals("inbox").find((entry) => entry.id === "REQ-CB-301").removedAt, "2026-11-26T10:00:00.000Z");
  sync.settleRemovals("inbox", ["REQ-CB-302"]);
  assert.deepEqual(idsOf("inbox"), ["REQ-CB-301", "REQ-CB-303"]);
  assert.deepEqual(idsOf("audits"), ["checkout"]);
  // Written before the moment was kept: still understood.
  storage.set(sync.GOVERNANCE_PENDING_KEY, JSON.stringify({ inbox: ["REQ-CB-304"], incidents: [], audits: [] }));
  assert.deepEqual(idsOf("inbox"), ["REQ-CB-304"]);
  assert.ok(!Number.isNaN(Date.parse(sync.getPendingRemovals("inbox")[0].removedAt)));
  // What the server says was cleared removes only the copies that are not newer than that.
  const kept = sync.dropClearedRecords(
    { a: { at: "2026-11-26T10:00:00Z" }, b: { at: "2026-11-26T12:00:00Z" }, c: { at: "2026-11-26T09:00:00Z" } },
    [{ id: "a", removedAt: "2026-11-26T11:00:00Z" }, { id: "b", removedAt: "2026-11-26T11:00:00Z" }, { id: "zzz", removedAt: "2026-11-26T11:00:00Z" }],
    (record) => record.at,
  );
  assert.deepEqual(Object.keys(kept.records).sort(), ["b", "c"]);
  assert.equal(kept.changed, true);
  assert.equal(sync.dropClearedRecords({ a: { at: "2026-11-26T12:00:00Z" } }, [], (record) => record.at).changed, false);
  storage.set(sync.GOVERNANCE_PENDING_KEY, "{broken");
  const logged = silenceConsoleError(() => assert.deepEqual(sync.getPendingRemovals("inbox"), []));
  assert.equal(logged.length, 1);
  storage.clear();
});

test("inbox decisions go to the server after each action and converge with other devices", async () => {
  storage.clear();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    // The decision is saved on this device at once and sent in the background.
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { attempts: 2 }));
    assert.ok(storage.has("devlife.governance_inbox.v1"));
    await approval.syncApprovalDecisions();
    assert.deepEqual([...bridge.data.inbox.keys()], ["REQ-CB-302"]);
    assert.equal(bridge.calls.at(-1).records[0].requestId, "REQ-CB-302");

    // Another device decided another request: it comes down and the screen is told.
    bridge.data.inbox.set("REQ-CB-301", decisionFor("REQ-CB-301", { decidedAt: "2026-11-20T16:00:00.000Z", attempts: 1 }));
    let told = 0;
    const stop = approval.subscribeToApprovalDecisions(() => { told += 1; });
    await approval.syncApprovalDecisions();
    stop();
    assert.equal(told, 1);
    assert.deepEqual(Object.keys(approval.loadStoredApprovalDecisions()).sort(), ["REQ-CB-301", "REQ-CB-302"]);

    // A newer local decision beats the server's older copy.
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { decidedAt: "2026-11-21T18:00:00.000Z", attempts: 4 }));
    await approval.syncApprovalDecisions();
    assert.equal(bridge.data.inbox.get("REQ-CB-302").attempts, 4);

    // The summary of what the server holds is what leadership reads.
    assert.deepEqual(approval.summarizeApprovalDecisions(await approval.fetchApprovalDecisionsFor("someone")), {
      resolvedCount: 2, totalCount: 12, accuracyPercent: 40, // 2 correct decisions out of 1 + 4 tries
    });

    // Clearing sends the removals; nothing comes back from the server.
    approval.clearStoredApprovalDecisions();
    await approval.syncApprovalDecisions();
    assert.deepEqual([...bridge.data.inbox.keys()], []);
    assert.deepEqual(approval.loadStoredApprovalDecisions(), {});
    assert.deepEqual(sync.getPendingRemovals("inbox"), []);
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
  }
});

test("an offline device keeps working, keeps its removals and sends everything when the server is back", async () => {
  storage.clear();
  const bridge = fakeBridge();
  bridge.data.inbox.set("REQ-CB-301", decisionFor("REQ-CB-301", { attempts: 1 }));
  sync.setGovernanceTransport(bridge.transport);
  const warned = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warned.push(args);
  try {
    await approval.syncApprovalDecisions();
    assert.ok(approval.loadStoredApprovalDecisions()["REQ-CB-301"]);

    bridge.state.offline = true;
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302"));
    approval.clearStoredApprovalDecisions();
    await new Promise((resolve) => setTimeout(resolve, 5));
    // Decided after clearing: later than the removal, so it is a new record.
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-304", { attempts: 2, decidedAt: new Date().toISOString() }));
    await approval.syncApprovalDecisions();
    // Saved on the device, never lost, and the failure did not surface.
    assert.deepEqual(Object.keys(approval.loadStoredApprovalDecisions()), ["REQ-CB-304"]);
    assert.ok(sync.getPendingRemovals("inbox").some((entry) => entry.id === "REQ-CB-301"));
    assert.ok(sync.getPendingRemovals("inbox").every((entry) => !Number.isNaN(Date.parse(entry.removedAt))));
    assert.ok(warned.length >= 1);

    bridge.state.offline = false;
    await approval.syncApprovalDecisions();
    assert.deepEqual([...bridge.data.inbox.keys()], ["REQ-CB-304"]);
    assert.deepEqual(Object.keys(approval.loadStoredApprovalDecisions()), ["REQ-CB-304"]);
    assert.deepEqual(sync.getPendingRemovals("inbox"), []);
  } finally {
    console.warn = originalWarn;
    sync.setGovernanceTransport();
    storage.clear();
  }
});

test("War Room diagnoses and OpenAPI audits are sent with the server's field names and come back merged", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    incidents.recordIncidentDiagnosis("inc-cb-101", "a");
    incidents.recordIncidentDiagnosis("inc-cb-102", "b");
    await incidents.syncIncidentResolutions();
    const sent = bridge.data.incidents.get("inc-cb-101");
    assert.deepEqual(Object.keys(sent).sort(), ["attempts", "incidentId", "isCorrect", "resolvedAt", "selectedOption"]);
    assert.equal(sent.isCorrect, true);
    assert.equal(bridge.data.incidents.get("inc-cb-102").isCorrect, false);

    // Another device resolved another incident, and this one's older copy of 102 does not win over a newer remote one.
    bridge.data.incidents.set("inc-cb-103", { incidentId: "inc-cb-103", selectedOption: "a", isCorrect: true, attempts: 1, resolvedAt: "2026-11-26T16:00:00.000Z" });
    bridge.data.incidents.set("inc-cb-102", { incidentId: "inc-cb-102", selectedOption: "a", isCorrect: true, attempts: 3, resolvedAt: "2099-01-01T00:00:00.000Z" });
    bridge.data.incidents.set("not-in-the-catalog", { incidentId: "not-in-the-catalog", selectedOption: "a", isCorrect: true, attempts: 1, resolvedAt: "2026-11-26T16:00:00.000Z" });
    await incidents.syncIncidentResolutions();
    const local = incidents.getIncidentResolutions();
    assert.equal(local["inc-cb-103"].resolved, true);
    assert.equal(local["inc-cb-102"].resolved, true);
    assert.equal(local["inc-cb-102"].attempts, 3);
    assert.equal(local["not-in-the-catalog"], undefined);
    assert.deepEqual(
      incidents.summarizeIncidentResolutions(await incidents.fetchIncidentResolutionsFor("someone")),
      { resolvedCount: 3, totalCount: 32 }, // 101, 102 and 103: the unknown incident does not count
    );

    governance.recordSuccessfulAudit("checkout", 2, new Date("2026-11-26T15:00:00Z"));
    await governance.syncAuditedContracts();
    assert.deepEqual(bridge.data.audits.get("checkout"), { contractId: "checkout", auditedAt: "2026-11-26T15:00:00.000Z", attempts: 2 });
    bridge.data.audits.set("lojas", { contractId: "lojas", auditedAt: "2026-11-26T17:00:00.000Z", attempts: 1 });
    await governance.syncAuditedContracts();
    assert.deepEqual(Object.keys(governance.loadAuditedContracts()).sort(), ["checkout", "lojas"]);
    assert.deepEqual(governance.summarizeAudits(await governance.fetchAuditedContractsFor("someone")), { auditedCount: 2, totalCount: 8 });
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
    incidents.refreshIncidentResolutions();
  }
});

test("leadership metrics come from the server; only the person's own numbers may fall back to this browser", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();
  const bridge = fakeBridge();
  bridge.data.inbox.set("REQ-CB-301", decisionFor("REQ-CB-301", { attempts: 1 }));
  bridge.data.inbox.set("REQ-CB-302", decisionFor("REQ-CB-302", { attempts: 3 }));
  bridge.data.audits.set("checkout", { contractId: "checkout", auditedAt: "2026-11-26T15:00:00.000Z", attempts: 1 });
  bridge.data.incidents.set("inc-cb-101", { incidentId: "inc-cb-101", selectedOption: "a", isCorrect: true, attempts: 1, resolvedAt: "2026-11-26T15:00:00.000Z" });
  bridge.data.incidents.set("inc-cb-102", { incidentId: "inc-cb-102", selectedOption: "b", isCorrect: false, attempts: 1, resolvedAt: "2026-11-26T15:00:00.000Z" });
  sync.setGovernanceTransport(bridge.transport);
  const logged = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logged.push(args);
  try {
    const other = await metrics.loadGovernanceMetrics("collaborator", false);
    assert.deepEqual(other, {
      inbox: { resolvedCount: 2, totalCount: 12, accuracyPercent: 50 },
      audits: { auditedCount: 1, totalCount: 8, accuracyPercent: 100 },
      activities: { lintedCount: 0, reportsCount: 0, modulesCompleted: 0, sheet: false, stress: false, circuit: false },
      incidents: { resolvedCount: 1, totalCount: 32, firstAttemptAccuracyPercent: 50, streak: null },
      source: "server",
    });

    // This browser holds one decision of its own; with the server away, only the person's own view may use it.
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-304"));
    bridge.state.offline = true;
    const own = await metrics.loadGovernanceMetrics("me", true);
    assert.equal(own.source, "local");
    assert.equal(own.inbox.resolvedCount, 1);
    await assert.rejects(metrics.loadGovernanceMetrics("collaborator", false), /offline/);
  } finally {
    console.warn = originalWarn;
    sync.setGovernanceTransport();
    storage.clear();
    incidents.refreshIncidentResolutions();
  }
  assert.ok(logged.length >= 1);

  // Without a server at all (storage.mode=local) there are no other people's numbers to show.
  await assert.rejects(metrics.loadGovernanceMetrics("collaborator", false), /servidor/);
  assert.equal((await metrics.loadGovernanceMetrics("me", true)).source, "local");
});

test("a cleared record is not brought back by another device that still holds an older copy", async () => {
  storage.clear();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    // Device A decided REQ-CB-302 and then cleared its history.
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { attempts: 2 }));
    await approval.syncApprovalDecisions();
    assert.ok(bridge.data.inbox.has("REQ-CB-302"));
    approval.clearStoredApprovalDecisions();
    await approval.syncApprovalDecisions();
    assert.equal(bridge.data.inbox.size, 0);
    assert.ok(bridge.tombstones.inbox.has("REQ-CB-302"));
    assert.deepEqual(sync.getPendingRemovals("inbox"), []);

    // Device B never saw the clearing and sends its own older copy at its next start: the bridge ignores it and, in the
    // answer, tells B that it was cleared, so B drops it instead of keeping (and sending) it forever.
    storage.clear();
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { attempts: 2 }));
    await approval.syncApprovalDecisions();
    assert.equal(bridge.data.inbox.size, 0);
    assert.deepEqual(approval.loadStoredApprovalDecisions(), {});

    // A decision made after the clearing is a new record and is accepted.
    await new Promise((resolve) => setTimeout(resolve, 5));
    approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302", { attempts: 1, decidedAt: new Date().toISOString() }));
    await approval.syncApprovalDecisions();
    assert.ok(bridge.data.inbox.has("REQ-CB-302"));
    assert.ok(approval.loadStoredApprovalDecisions()["REQ-CB-302"]);

    // The same rule protects the other two channels.
    governance.recordSuccessfulAudit("checkout", 1, new Date("2026-11-20T10:00:00Z"));
    await governance.syncAuditedContracts();
    bridge.tombstones.audits.set("checkout", "2026-11-21T10:00:00.000Z");
    bridge.data.audits.delete("checkout");
    await governance.syncAuditedContracts();
    assert.deepEqual(governance.loadAuditedContracts(), {});
    assert.equal(bridge.data.audits.size, 0);
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
  }
});

test("the daily streak is a run of UTC days that is alive while it ends today or yesterday", () => {
  const day = (iso) => ({ [iso]: "x" });
  assert.equal(incidents.getStreakRecord({}), null);
  assert.deepEqual(incidents.getStreakRecord({ ...day("2026-11-26") }), { currentStreak: 1, lastDateUtc: "2026-11-26" });
  assert.deepEqual(
    incidents.getStreakRecord({ ...day("2026-11-20"), ...day("2026-11-24"), ...day("2026-11-25"), ...day("2026-11-26") }),
    { currentStreak: 3, lastDateUtc: "2026-11-26" },
  );
  // Across the end of a month and of a year.
  assert.deepEqual(incidents.getStreakRecord({ ...day("2026-12-31"), ...day("2027-01-01") }), { currentStreak: 2, lastDateUtc: "2027-01-01" });
  assert.deepEqual(incidents.getStreakRecord({ ...day("2026-10-31"), ...day("2026-11-01") }), { currentStreak: 2, lastDateUtc: "2026-11-01" });

  const record = { currentStreak: 5, lastDateUtc: "2026-11-25" };
  assert.equal(incidents.effectiveStreak(record, new Date("2026-11-25T23:59:00Z")), 5);
  assert.equal(incidents.effectiveStreak(record, new Date("2026-11-26T00:00:00Z")), 5);
  assert.equal(incidents.effectiveStreak(record, new Date("2026-11-27T00:00:00Z")), 0);
  assert.equal(incidents.effectiveStreak(null, new Date("2026-11-26T00:00:00Z")), 0);

  // Days of a run reported by the server join this device's history, each with that day's own incident.
  const joined = incidents.addStreakDaysToHistory({ "2026-11-26": "kept" }, { currentStreak: 3, lastDateUtc: "2026-11-26" });
  assert.equal(joined.changed, true);
  assert.deepEqual(Object.keys(joined.history).sort(), ["2026-11-24", "2026-11-25", "2026-11-26"]);
  assert.equal(joined.history["2026-11-26"], "kept");
  assert.equal(joined.history["2026-11-25"], incidents.getDailyIncidentScenario(new Date("2026-11-25T00:00:00Z")).id);
  assert.equal(incidents.addStreakDaysToHistory(joined.history, { currentStreak: 3, lastDateUtc: "2026-11-26" }).changed, false);
});

test("the streak is sent with the diagnoses and two devices add their days instead of shortening each other", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();
  const bridge = fakeBridge();
  sync.setGovernanceTransport(bridge.transport);
  try {
    // Device A resolved the daily incident on the 24th and 25th (history only: the days came from the past).
    const dayOf = (iso) => incidents.getDailyIncidentScenario(new Date(`${iso}T12:00:00Z`)).id;
    storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, JSON.stringify({ "2026-11-24": dayOf("2026-11-24"), "2026-11-25": dayOf("2026-11-25") }));
    await incidents.syncIncidentResolutions();
    assert.deepEqual(bridge.calls.at(-1).extra, { streak: { currentStreak: 2, lastDateUtc: "2026-11-25" } });
    assert.deepEqual(bridge.state.streak, { currentStreak: 2, lastDateUtc: "2026-11-25" });

    // Device B only has the 26th. Its own run is 1 day long, but it touches A's run (ends the day before): the server
    // joins them and B learns about the 24th and the 25th from the answer.
    storage.clear();
    storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, JSON.stringify({ "2026-11-26": dayOf("2026-11-26") }));
    let told = 0;
    const stop = incidents.subscribeToIncidentLab(() => { told += 1; });
    bridge.state.streak = { currentStreak: 2, lastDateUtc: "2026-11-25" };
    await incidents.syncIncidentResolutions();
    stop();
    assert.ok(told >= 1);
    assert.deepEqual(incidents.getStreakRecord(incidents.getDailyIncidentHistory()), { currentStreak: 3, lastDateUtc: "2026-11-26" });

    assert.deepEqual(bridge.state.streak, { currentStreak: 3, lastDateUtc: "2026-11-26" });

    // A device that knows fewer days never shortens it, and a run that is apart (older) never replaces it.
    await bridge.transport.push("incidents", [], [], { streak: { currentStreak: 1, lastDateUtc: "2026-11-26" } });
    await bridge.transport.push("incidents", [], [], { streak: { currentStreak: 2, lastDateUtc: "2026-11-25" } });
    await bridge.transport.push("incidents", [], [], { streak: { currentStreak: 9, lastDateUtc: "2026-11-20" } });
    assert.deepEqual(bridge.state.streak, { currentStreak: 3, lastDateUtc: "2026-11-26" });

    // A run that is apart and later starts over (the person missed days): that is the streak now.
    await bridge.transport.push("incidents", [], [], { streak: { currentStreak: 2, lastDateUtc: "2026-12-05" } });
    assert.deepEqual(bridge.state.streak, { currentStreak: 2, lastDateUtc: "2026-12-05" });
    bridge.state.streak = { currentStreak: 3, lastDateUtc: "2026-11-26" };

    // Leadership reads it from the server, as a run that may have ended.
    const state = await incidents.fetchIncidentStateFor("someone");
    assert.deepEqual(state.streak, { currentStreak: 3, lastDateUtc: "2026-11-26" });
    const loaded = await metrics.loadGovernanceMetrics("collaborator", false);
    assert.deepEqual(loaded.incidents.streak, { currentStreak: 3, lastDateUtc: "2026-11-26" });
    assert.equal(incidents.effectiveStreak(loaded.incidents.streak, new Date("2026-11-27T10:00:00Z")), 3);
    assert.equal(incidents.effectiveStreak(loaded.incidents.streak, new Date("2026-11-28T10:00:00Z")), 0);

    // A history that cannot be read keeps the streak out of the sync and never blocks the diagnoses.
    storage.set(incidents.DAILY_INCIDENT_STREAK_KEY, "{broken");
    const logged = silenceConsoleError(() => {});
    void logged;
    const before = bridge.calls.length;
    const originalError = console.error;
    const errors = [];
    console.error = (...args) => errors.push(args);
    try {
      await incidents.syncIncidentResolutions();
    } finally {
      console.error = originalError;
    }
    assert.equal(bridge.calls.length, before + 1);
    assert.equal(bridge.calls.at(-1).extra, undefined);
    assert.ok(errors.length >= 1);
  } finally {
    sync.setGovernanceTransport();
    storage.clear();
    incidents.refreshIncidentResolutions();
  }
});

// The real server, over real HTTP -------------------------------------------------------------------------------

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

test("a student asking for another person's governance records gets HTTP 403 from the real server", async (context) => {
  const compiled = join(repoRoot, "target", "classes", "com", "devlife", "persistence", "StorageApiServer.class");

  if (!existsSync(compiled)) {
    context.skip("target/classes is missing: run `mvn compile` first");
    return;
  }

  const workdir = mkdtempSync(join(tmpdir(), "devlife-probe-"));
  let classpath;

  try {
    const output = join(workdir, "classpath.txt");

    execFileSync("mvn", ["-q", "-o", "dependency:build-classpath", `-Dmdep.outputFile=${output}`], { cwd: repoRoot, stdio: "pipe" });
    classpath = readFileSync(output, "utf8").trim();
  } catch (error) {
    context.skip(`Maven could not resolve the dependencies (${String(error.message).split("\n")[0]})`);
    return;
  }

  const port = await freePort();
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
  const classes = process.env.DEVLIFE_TEST_CLASSES ? `${process.env.DEVLIFE_TEST_CLASSES}:` : "";
  const serverClass = join(process.env.DEVLIFE_TEST_CLASSES || join(repoRoot, "target", "classes"), "com", "devlife", "persistence", "StorageApiServer.class");
  const hasActivitiesRoute = readFileSync(serverClass).includes(Buffer.from("governance/activities/"));
  // The database is unreachable on purpose (port 1): "allowed" ends in "unavailable", "forbidden" never gets that far.
  const server = spawn(java, [
    "-Dstorage.mode=mysql", "-Dmysql.host=127.0.0.1", "-Dmysql.port=1", "-Dmysql.user=probe", "-Dmysql.password=probe",
    `-Dapi.port=${port}`, `-Druntime.log=${join(workdir, "runtime.log")}`,
    "-cp", `${classes}${join(repoRoot, "target", "classes")}:${classpath}`,
    join(repoRoot, "frontend", "scripts", "fixtures", "GovernanceAccessProbe.java"),
  ], { cwd: workdir, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  server.stderr.on("data", (chunk) => { stderr += chunk; });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the probe server did not start in time:\n${stderr}`)), 90_000);
      let seen = "";
      server.stdout.on("data", (chunk) => {
        seen += chunk;
        if (seen.includes("READY")) {
          clearTimeout(timer);
          resolve();
        }
      });
      server.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`the probe server exited (${code}):\n${stderr}`));
      });
    });

    const studentA = "aaaaaaaa-0000-4000-8000-000000000001";
    const studentB = "bbbbbbbb-0000-4000-8000-000000000002";
    const call = async (method, path, token, body) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    };

    // A student reading somebody else's records: forbidden, on each of the three endpoints.
    for (const path of [`governance/inbox/${studentB}`, `incidents/${studentB}`, `governance/audits/${studentB}`, ...(hasActivitiesRoute ? [`governance/activities/${studentB}`] : [])]) {
      const refused = await call("GET", path, "student-a");
      assert.equal(refused.status, 403, path);
      assert.equal(refused.body.error.code, "FORBIDDEN", path);
    }

    // ... while asking for their own, or being leadership, passes the permission check (the database is away on
    // purpose, so it ends in "unavailable": anything but 401 and 403 means it was allowed).
    for (const [token, path] of [["student-a", `governance/inbox/${studentA}`], ["student-a", `incidents/${studentA}`],
      ["manager", `governance/inbox/${studentB}`], ["manager", `incidents/${studentB}`], ["manager", `governance/audits/${studentB}`], ...(hasActivitiesRoute ? [["manager", `governance/activities/${studentB}`]] : [])]) {
      const allowed = await call("GET", path, token);
      assert.ok(allowed.status !== 403 && allowed.status !== 401, `${token} ${path} was refused with ${allowed.status}`);
      assert.equal(allowed.status, 503, `${token} ${path}`);
    }

    // No session, an unknown session and a malformed user id are refused before anything else.
    assert.equal((await call("GET", `governance/inbox/${studentB}`)).status, 401);
    assert.equal((await call("GET", `incidents/${studentB}`, "nobody")).status, 401);
    assert.equal((await call("GET", "incidents/not%20a%20user", "student-a")).status, 400);

    // A sync names nobody: it writes the signed-in user's own records, so there is no other person to write for.
    assert.equal((await call("POST", "incidents/sync", "student-a", { resolutions: [{ incidentId: "x!" }] })).status, 400);
    assert.equal((await call("POST", "governance/inbox/sync", "student-a", { decisions: [], streak: { currentStreak: 0, lastDateUtc: "2026-11-26" } })).status, 503);
    assert.equal((await call("POST", "incidents/sync", "student-a", { streak: { currentStreak: 0, lastDateUtc: "2026-11-26" } })).status, 400);
    assert.equal((await call("POST", "incidents/sync", "student-a", { streak: { currentStreak: 2, lastDateUtc: "2999-01-01" } })).status, 400);
    assert.equal((await call("POST", "incidents/sync", "student-a", { streak: { currentStreak: 2, lastDateUtc: "26/11/2026" } })).status, 400);
    assert.equal((await call("POST", "incidents/sync", "student-a", { remove: [{ id: "REQ-1", removedAt: "tomorrow" }] })).status, 400);
    assert.equal((await call("POST", "incidents/sync", "student-a", { remove: [7] })).status, 400);
  } finally {
    server.kill();
  }
});
