import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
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
const concepts = await vite.ssrLoadModule("/src/generated/concepts.json");
const videos = await vite.ssrLoadModule("/src/generated/videoManifest.json");
test.after(() => vite.close());

test("incident catalog has twelve distinct tickets and valid lesson, log and payload links", () => {
  const pool = incidents.getIncidentScenarios();
  assert.equal(pool.length, 12);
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

test("audits require all answers and the right decision for each contract", () => {
  assert.equal(governance.API_GOVERNANCE_CONTRACTS.length, 4);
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
