import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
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

test("API interpretation guide covers the required methods, statuses and progressive examples", () => {
  assert.deepEqual(guide.HTTP_METHODS.map((item) => item.method), ["GET", "POST", "PUT", "PATCH", "DELETE"]);
  assert.deepEqual(guide.HTTP_STATUSES.map((item) => item.code), [200, 201, 400, 401, 403, 404, 422, 429, 500, 503]);
  assert.deepEqual(guide.HTTP_HEADERS.map((item) => item.name), ["X-Correlation-Id", "Authorization", "Content-Type"]);
  assert.equal(guide.API_STUDY_CASES.length, 3);
  assert.match(guide.API_STUDY_CASES[0].response, /201 Created/);
  assert.match(guide.API_STUDY_CASES[1].response, /application\/problem\+json/);
  assert.match(guide.API_STUDY_CASES[2].request, /Idempotency-Key/);
});

test("internal gateway guide maps the five steps and six General Info fields with complete legends", () => {
  assert.deepEqual(gateway.GATEWAY_BREADCRUMBS, ["Dashboard", "Apis", "Criar"]);
  assert.deepEqual(gateway.GATEWAY_STEPS.map((step) => step.label), ["General Info", "Upstream", "App", "Credential", "Result"]);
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

test("sandbox compliance percentage reflects the fields filled correctly", () => {
  const empty = gateway.evaluateGatewayDraft(gateway.EMPTY_GATEWAY_DRAFT);
  assert.equal(empty.percent, 0);
  assert.equal(empty.compliantCount, 0);
  const complete = {
    name: "cb-checkout-pedidos",
    description: "Consulta de pedidos mantida pela Squad Checkout.",
    scope: "Interno",
    flow: "Proxy",
    group: "Pagamentos",
    squad: "squad-checkout",
    visibility: "Catálogo interno",
  };
  assert.equal(gateway.evaluateGatewayDraft(complete).percent, 100);
  assert.equal(gateway.evaluateGatewayDraft({ ...complete, group: "" }).percent, 83);
  assert.equal(gateway.evaluateGatewayDraft({ ...complete, scope: "Externo" }).percent, 83);
  assert.equal(gateway.evaluateGatewayDraft({ ...complete, visibility: "Pública" }).percent, 67);
  assert.equal(gateway.evaluateGatewayDraft({ ...complete, name: "Pedidos" }).percent, 83);
  assert.equal(gateway.evaluateGatewayDraft({ ...gateway.EMPTY_GATEWAY_DRAFT, name: complete.name }).percent, 17);
});

test("wizard previews explain steps 2 (Upstream) and 4 (Credential)", () => {
  assert.deepEqual(gateway.GATEWAY_STEP_GUIDES.map((guide) => guide.stepId), [2, 4]);
  const [upstream, credential] = gateway.GATEWAY_STEP_GUIDES;
  assert.match(JSON.stringify(upstream), /svc\.cluster\.local/);
  assert.match(JSON.stringify(upstream), /3000/);
  assert.match(JSON.stringify(upstream), /retry/i);
  assert.match(JSON.stringify(credential), /Client ID/);
  assert.match(JSON.stringify(credential), /Bearer/);
  assert.match(JSON.stringify(credential), /mTLS/);
  for (const guide of gateway.GATEWAY_STEP_GUIDES) {
    assert.ok(guide.topics.length >= 3 && guide.commonMistake && guide.goldenRule && guide.example);
  }
});

test("approval inbox requests are consistent with the governance rules", () => {
  const requests = approval.API_REGISTRATION_REQUESTS;
  assert.deepEqual(requests.map((request) => request.id), ["REQ-CB-301", "REQ-CB-302", "REQ-CB-303", "REQ-CB-304"]);
  assert.deepEqual(requests.map((request) => request.expectedVerdict), ["REJECT", "APPROVE", "REJECT", "REJECT"]);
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
  assert.deepEqual(approval.getGovernanceInboxSummary(), { resolvedCount: 0, totalCount: 4, accuracyPercent: 0 });

  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302"));
  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-301", { attempts: 3 }));
  const loaded = approval.loadStoredApprovalDecisions();
  assert.deepEqual(Object.keys(loaded).sort(), ["REQ-CB-301", "REQ-CB-302"]);
  assert.equal(loaded["REQ-CB-302"].status, "APPROVED");
  assert.equal(loaded["REQ-CB-301"].status, "CHANGES_REQUESTED");
  assert.equal(loaded["REQ-CB-302"].decidedAt, "2026-11-20T10:00:00.000Z");
  assert.ok(storage.has("devlife.governance_inbox.v1"));

  // 2 resolved requests in 1 + 3 decisions: 2 correct out of 4 decisions.
  assert.deepEqual(approval.getGovernanceInboxSummary(), { resolvedCount: 2, totalCount: 4, accuracyPercent: 50 });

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
  assert.deepEqual(governance.getAuditedContractsSummary(), { auditedCount: 0, totalCount: 4 });
  governance.recordSuccessfulAudit("checkout", 2, new Date("2026-11-26T15:00:00Z"));
  governance.recordSuccessfulAudit("checkout", 1, new Date("2026-11-26T16:00:00Z"));
  governance.recordSuccessfulAudit("lojas");
  assert.deepEqual(governance.getAuditedContractsSummary(), { auditedCount: 2, totalCount: 4 });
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
  assert.deepEqual(summary, { unlockedCount: 2, completedCount: 1, totalChapters: playbook.PLAYBOOK_CHAPTERS.length });
  assert.deepEqual(report.summarizePlaybook([]), { unlockedCount: 0, completedCount: 0, totalChapters: playbook.PLAYBOOK_CHAPTERS.length });
  assert.equal(report.summarizePlaybook([{ id: "unknown-module", title: "x", completed: 3, total: 3, percent: 100 }]).unlockedCount, 0);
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
  assert.equal(data.playbook.unlockedCount, 2);
  assert.deepEqual(data.incidents.data, { resolvedCount: 1, totalCount: 12, streak: 2 });
  assert.deepEqual(data.governance.data, { inboxResolved: 1, inboxTotal: 4, auditedContracts: 1, totalContracts: 4, accuracyPercent: 50 });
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
  assert.deepEqual(data.governance.data, { inboxResolved: 3, inboxTotal: 4, auditedContracts: 2, totalContracts: 4, accuracyPercent: 75 });
  // The streak is the server's (it ends yesterday, so it is still alive): no more "unavailable" for leadership.
  assert.deepEqual(data.incidents.data, { resolvedCount: 5, totalCount: 12, streak: 4 });
  assert.equal(data.incidents.note, null);
  assert.equal(data.collaborator.email, null);
  assert.equal(data.playbook.unlockedCount, 2);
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
  const keys = { inbox: "requestId", incidents: "incidentId", audits: "contractId" };
  const moments = { inbox: "decidedAt", incidents: "resolvedAt", audits: "auditedAt" };
  const fields = { inbox: "decisions", incidents: "resolutions", audits: "audits" };
  const data = { inbox: new Map(), incidents: new Map(), audits: new Map() };
  const tombstones = { inbox: new Map(), incidents: new Map(), audits: new Map() };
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
      resolvedCount: 2, totalCount: 4, accuracyPercent: 40, // 2 correct decisions out of 1 + 4 tries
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
      { resolvedCount: 3, totalCount: 12 }, // 101, 102 and 103: the unknown incident does not count
    );

    governance.recordSuccessfulAudit("checkout", 2, new Date("2026-11-26T15:00:00Z"));
    await governance.syncAuditedContracts();
    assert.deepEqual(bridge.data.audits.get("checkout"), { contractId: "checkout", auditedAt: "2026-11-26T15:00:00.000Z", attempts: 2 });
    bridge.data.audits.set("lojas", { contractId: "lojas", auditedAt: "2026-11-26T17:00:00.000Z", attempts: 1 });
    await governance.syncAuditedContracts();
    assert.deepEqual(Object.keys(governance.loadAuditedContracts()).sort(), ["checkout", "lojas"]);
    assert.deepEqual(governance.summarizeAudits(await governance.fetchAuditedContractsFor("someone")), { auditedCount: 2, totalCount: 4 });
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
      inbox: { resolvedCount: 2, totalCount: 4, accuracyPercent: 50 },
      audits: { auditedCount: 1, totalCount: 4 },
      incidents: { resolvedCount: 1, totalCount: 12, streak: null },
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
  // The database is unreachable on purpose (port 1): "allowed" ends in "unavailable", "forbidden" never gets that far.
  const server = spawn(java, [
    "-Dstorage.mode=mysql", "-Dmysql.host=127.0.0.1", "-Dmysql.port=1", "-Dmysql.user=probe", "-Dmysql.password=probe",
    `-Dapi.port=${port}`, `-Druntime.log=${join(workdir, "runtime.log")}`,
    "-cp", `${join(repoRoot, "target", "classes")}:${classpath}`,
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
    for (const path of [`governance/inbox/${studentB}`, `incidents/${studentB}`, `governance/audits/${studentB}`]) {
      const refused = await call("GET", path, "student-a");
      assert.equal(refused.status, 403, path);
      assert.equal(refused.body.error.code, "FORBIDDEN", path);
    }

    // ... while asking for their own, or being leadership, passes the permission check (the database is away on
    // purpose, so it ends in "unavailable": anything but 401 and 403 means it was allowed).
    for (const [token, path] of [["student-a", `governance/inbox/${studentA}`], ["student-a", `incidents/${studentA}`],
      ["manager", `governance/inbox/${studentB}`], ["manager", `incidents/${studentB}`], ["manager", `governance/audits/${studentB}`]]) {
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
