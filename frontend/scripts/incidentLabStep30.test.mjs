import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";
const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
};

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const incidents = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
test.after(() => vite.close());

test("the mobile list and detail are separate and back preserves URL search and filters", async () => {
  const [view, css] = await Promise.all([
    readFile(new URL("../src/pages/IncidentLab/IncidentLabView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/index.css", import.meta.url), "utf8"),
  ]);
  const original = new URLSearchParams("q=checkout&severidade=P2+-+ALTO&modulo=fundamentals&nivel=AVANÇADO&incidente=inc-cb-201");
  const list = incidents.updateIncidentSearchParams(original, { incidente: null });

  assert.equal(list.get("q"), "checkout");
  assert.equal(list.get("severidade"), "P2 - ALTO");
  assert.equal(list.get("modulo"), "fundamentals");
  assert.equal(list.get("nivel"), "AVANÇADO");
  assert.equal(list.has("incidente"), false);
  assert.match(view, /searchParams\.get\("q"\)/);
  assert.match(view, /searchParams\.get\("severidade"\)/);
  assert.match(view, /searchParams\.get\("modulo"\)/);
  assert.match(view, /searchParams\.get\("nivel"\)/);
  assert.match(view, /incident-master-detail--detail/);
  assert.match(view, /← Voltar para (?:a lista|fila)/);
  assert.match(view, /updateIncidentFilters\(\{ incidente: null \}\)/);
  assert.match(css, /@media \(max-width: 820px\)[\s\S]*?incident-master-detail--list > \.incident-detail-card\s*\{\s*display:\s*none/);
  assert.match(css, /incident-master-detail--detail > \.incident-sidebar\s*\{\s*display:\s*none/);
});

test("incident filters support readable categories and every severity", () => {
  const catalog = incidents.getIncidentScenarios();
  const all = { query: "", severity: "ALL", module: "ALL", difficulty: "ALL", dailyScenarioId: catalog[0].id };
  const fundamentals = incidents.filterIncidentScenarios(catalog, { ...all, module: "fundamentals" });
  const critical = incidents.filterIncidentScenarios(catalog, { ...all, severity: "P1 - CRÍTICO" });
  const highJdbc = incidents.filterIncidentScenarios(catalog, { ...all, severity: "P2 - ALTO", module: "jdbc" });

  assert.ok(fundamentals.length > 0);
  assert.ok(fundamentals.every((scenario) => scenario.relatedPlaybookModule === "fundamentals"));
  assert.ok(critical.length > 0);
  assert.ok(critical.every((scenario) => scenario.severity === "P1 - CRÍTICO"));
  assert.ok(highJdbc.length > 0);
  assert.ok(highJdbc.every((scenario) => scenario.severity === "P2 - ALTO" && scenario.relatedPlaybookModule === "jdbc"));
  assert.equal(incidents.incidentModuleLabel("fundamentals"), "Fundamentos de APIs");
  assert.equal(incidents.incidentModuleLabel("jdbc"), "Banco de dados e JDBC");
  assert.ok(catalog.every((scenario) => incidents.incidentModuleLabel(scenario.relatedPlaybookModule) !== scenario.relatedPlaybookModule));
  assert.ok(catalog.every((scenario) => incidents.incidentServiceLabel(scenario.serviceName) !== scenario.serviceName));
  assert.deepEqual(Object.keys(incidents.INCIDENT_SEVERITY_INFO), ["P1 - CRÍTICO", "P2 - ALTO", "P3 - MÉDIO"]);
  assert.match(incidents.INCIDENT_SEVERITY_INFO["P1 - CRÍTICO"].accessibleLabel, /Prioridade 1/);
  assert.match(incidents.INCIDENT_SEVERITY_INFO["P2 - ALTO"].description, /alto/);
  assert.match(incidents.INCIDENT_SEVERITY_INFO["P3 - MÉDIO"].description, /moderado/);
});

test("wrong and correct diagnoses produce failure and success; retry clears the attempt", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();
  const view = (
    await Promise.all([
      readFile(new URL("../src/pages/IncidentLab/IncidentLabView.tsx", import.meta.url), "utf8"),
      readFile(new URL("../src/pages/IncidentLab/components/IncidentQueueSidebar.tsx", import.meta.url), "utf8"),
      readFile(new URL("../src/pages/IncidentLab/components/IncidentDiagnosisPanel.tsx", import.meta.url), "utf8"),
      readFile(new URL("../src/pages/IncidentLab/components/IncidentPostMortem.tsx", import.meta.url), "utf8"),
    ])
  ).join("\n");
  const scenario = incidents.getIncidentScenarios()[0];
  const wrong = scenario.options.find((option) => !option.isRootCause);
  const right = scenario.options.find((option) => option.isRootCause);

  assert.ok(wrong && right);
  assert.equal(incidents.recordIncidentDiagnosis(scenario.id, wrong.id).resolution.resolved, false);
  assert.equal(incidents.recordIncidentDiagnosis(scenario.id, right.id).resolution.resolved, true);
  assert.match(view, /function handleRetry\(\)[\s\S]*?setAttemptState\(\{ scenarioId: activeScenario\.id, selectedOptionId: "", validatedOption: null \}\)/);
  assert.match(view, /Simular chamado novamente/);
  assert.match(view, /Confirmar Diagnóstico/);
  assert.match(view, /incidentServiceLabel\(scenario\.serviceName\)/);
  assert.match(view, /resultRef\.current\?\.focus\(\)/);
  assert.match(view, /ref=\{resultRef\}[\s\S]*?role="status"/);
  assert.ok(view.indexOf('className="lesson-challenge__options"') < view.indexOf("Confirmar Diagnóstico"));
  assert.ok(view.indexOf("Confirmar Diagnóstico") < view.indexOf('ref={resultRef}'));
});

test("daily ticket, streak, history and reset boundary use Sao Paulo calendar dates", () => {
  const beforeUtcMidnight = new Date("2026-02-15T00:00:00.000Z");
  const afterBrazilMidnight = new Date("2026-02-15T03:00:00.000Z");

  assert.equal(incidents.getIncidentDate(new Date("2026-02-14T20:59:59.999Z")), "2026-02-14");
  assert.equal(incidents.getIncidentDate(beforeUtcMidnight), "2026-02-14");
  assert.equal(incidents.getIncidentDate(afterBrazilMidnight), "2026-02-15");
  assert.equal(
    incidents.getDailyIncidentScenario(beforeUtcMidnight).id,
    incidents.getDailyIncidentScenario(new Date("2026-02-14T23:00:00.000Z")).id,
  );
  const history = { "2026-02-13": "inc-cb-101", "2026-02-14": "inc-cb-102" };
  assert.equal(incidents.getDailyIncidentStreak(history, beforeUtcMidnight), 2);
  assert.equal(incidents.getDailyIncidentStreak(history, afterBrazilMidnight), 2);
  assert.equal(incidents.effectiveStreak({ currentStreak: 2, lastDateUtc: "2026-02-14" }, beforeUtcMidnight), 2);
  assert.equal(incidents.effectiveStreak({ currentStreak: 2, lastDateUtc: "2026-02-14" }, afterBrazilMidnight), 2);

  const dayScenario = incidents.getDailyIncidentScenario(beforeUtcMidnight);
  incidents.recordDailyIncident(dayScenario.id, beforeUtcMidnight);
  assert.equal(JSON.parse(storage.get(incidents.DAILY_INCIDENT_STREAK_KEY))["2026-02-14"], dayScenario.id);
});
