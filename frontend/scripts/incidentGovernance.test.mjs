import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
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
const governance = await vite.ssrLoadModule("/src/services/apiGovernanceService.ts");
const guide = await vite.ssrLoadModule("/src/services/apiInterpretationGuide.ts");
const guideTopics = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiGuideTopics.tsx");
const incidents = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
test.after(() => vite.close());

async function sourceFiles(directory) {
  const entries = await readdir(new URL(`../src/${directory}`, import.meta.url), { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(tsx?|mjs|js)$/.test(entry.name)) return [];
    return [{ path, text: await readFile(new URL(`../src/${path}`, import.meta.url), "utf8") }];
  }));
  return nested.flat();
}

test("the API governance page, navigation and command search contain no removed-platform references", async () => {
  const files = [
    ...(await sourceFiles("pages/ApiGovernance")),
    ...(await sourceFiles("components/navigation")),
    ...(await sourceFiles("platform/experience")),
  ];
  const removedTerms = [
    "Plataforma Interna",
    "InternalPlatform",
    "GatewayStudio",
    "TrafficSimulator",
    "ApiApprovalInbox",
    "internal-platform",
    "gateway-studio",
    "approval-inbox",
  ];

  for (const { path, text } of files) {
    for (const term of removedTerms) assert.equal(text.includes(term), false, `${path} retains ${term}`);
  }

  const page = files.find((item) => item.path.endsWith("ApiGovernance/ApiGovernanceView.tsx"));
  assert.ok(page);
  assert.match(page.text, /\["guide", "Guia prático"\]/);
  assert.match(page.text, /\["audit", "Auditoria de especificações"\]/);
  assert.match(page.text, /searchParams\.get\("secao"\) === "audit" \? "audit" : "guide"/);
  assert.match(page.text, /<OpenApiAuditLab \/>/);
});

test("the obsolete governance channel is absent from Firebase rules, MySQL API and migration", async () => {
  const files = [
    ["firestore.rules", new URL("../firestore.rules", import.meta.url)],
    ["migration", new URL("../scripts/firebase/migrateFromMysql.mjs", import.meta.url)],
    ["Java API", new URL("../../src/main/java/com/devlife/persistence/StorageApiServer.java", import.meta.url)],
    ["Java store", new URL("../../src/main/java/com/devlife/governance/GovernanceStore.java", import.meta.url)],
    ["MySQL schema", new URL("../../src/main/resources/db/schema.sql", import.meta.url)],
    ["Firebase guide", new URL("../../docs/firebase.md", import.meta.url)],
  ];

  for (const [label, url] of files) {
    const text = await readFile(url, "utf8");
    assert.doesNotMatch(text, /user_governance_decisions|governance\/inbox|channel.{0,30}inbox|"inbox"/i, label);
  }
});

test("OpenAPI contracts retain complete rules, feedback and audit-report generation", () => {
  const contracts = governance.getGovernanceContracts();
  assert.equal(contracts.length, 8);
  assert.equal(new Set(contracts.map((item) => item.id)).size, contracts.length);
  assert.equal(governance.GOVERNANCE_RULES.length, 5);

  for (const contract of contracts) {
    assert.match(contract.yaml, /^openapi: 3\.0\.3/m);
    const answers = Object.fromEntries(governance.GOVERNANCE_RULES.map((rule) => [rule.id, contract.rules[rule.id].compliant]));
    const expected = Object.values(answers).every(Boolean) ? "approve" : "reject";
    assert.equal(governance.evaluateGovernanceAudit(contract, answers, expected).correct, true);
    assert.equal(governance.evaluateGovernanceAudit(contract, answers, expected === "approve" ? "reject" : "approve").correct, false);
    assert.equal(governance.evaluateGovernanceAudit(contract, {}, expected).correct, false);
    const audit = governance.lintGovernanceContract(contract);
    assert.equal(audit.findings.length, governance.GOVERNANCE_RULES.length);
    assert.equal(audit.score, governance.getGovernanceComplianceScore(contract));
    assert.match(governance.buildContractAuditReport(contract), /Laudo de Auditoria de Contrato OpenAPI/);
    assert.equal(governance.evaluateGovernanceAudit(contract, {}, "approve").correct, false);
  }
  assert.deepEqual(contracts.slice(0, 4).map((item) => item.id), ["checkout", "catalogo", "frete", "lojas"]);
});

test("API interpretation keeps the four guide topics and defaults unknown selections safely", () => {
  assert.deepEqual(guide.API_GUIDE_TOPICS.map((topic) => topic.id), [
    "http-methods", "http-status-codes", "http-headers", "rfc-7807",
  ]);
  assert.equal(guide.selectApiGuideTopic("unknown").id, guide.DEFAULT_API_GUIDE_TOPIC);
  assert.deepEqual(guide.HTTP_METHODS.map((item) => item.method), ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
  assert.deepEqual(guide.HTTP_STATUSES.map((item) => item.code), [200, 201, 204, 301, 304, 400, 401, 403, 404, 422, 429, 500, 503]);
  assert.deepEqual(guide.HTTP_HEADERS.map((item) => item.name), ["Content-Type", "Authorization", "X-Correlation-Id", "Idempotency-Key", "Accept"]);
  assert.equal(guide.API_STUDY_CASES.length, 3);
  assert.match(guide.API_STUDY_CASES[0].response, /201 Created/);
  assert.match(guide.API_STUDY_CASES[1].response, /application\/problem\+json/);
  assert.match(guide.API_STUDY_CASES[2].request, /Idempotency-Key/);
});

test("the API guide renders its accessible topic tabs and only the selected topic details", () => {
  const render = (initialTopic) => renderToStaticMarkup(createElement(guideTopics.ApiGuideTopics, initialTopic ? { initialTopic } : {}));
  const markers = {
    "http-methods": "Ficha de atendimento",
    "http-status-codes": "Pares que mais confundem",
    "http-headers": "No API Gateway:",
    "rfc-7807": "Resposta 422 comentada",
  };
  const first = render();

  assert.match(first, /id="api-guide-tab-http-methods"[^>]*aria-selected="true"/);
  assert.equal((first.match(/role="tab"/g) ?? []).length, 4);
  assert.equal((first.match(/aria-selected="true"/g) ?? []).length, 1);

  for (const topic of guide.API_GUIDE_TOPICS) {
    const html = render(topic.id);

    assert.match(html, new RegExp(`id="api-guide-tab-${topic.id}"[^>]*aria-selected="true"`));
    assert.match(html, new RegExp(`role="tabpanel"[^>]*aria-labelledby="api-guide-tab-title-${topic.id}"`));
    assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 1);
    for (const [id, marker] of Object.entries(markers)) assert.equal(html.includes(marker), id === topic.id, `${topic.id}: ${id}`);
  }
});

test("incident catalog and daily selection remain usable alongside the OpenAPI-only audit", () => {
  const catalog = incidents.getIncidentScenarios();
  assert.ok(catalog.length >= 30);
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
  const selected = incidents.getDailyIncidentScenario(new Date("2026-12-21T12:00:00Z"));
  assert.ok(catalog.some((item) => item.id === selected.id));
});
