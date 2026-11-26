import assert from "node:assert/strict";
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
const incidents = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
const governance = await vite.ssrLoadModule("/src/services/apiGovernanceService.ts");
const guide = await vite.ssrLoadModule("/src/services/apiInterpretationGuide.ts");
const approval = await vite.ssrLoadModule("/src/services/apiApprovalService.ts");
const report = await vite.ssrLoadModule("/src/services/reportExportService.ts");
const playbook = await vite.ssrLoadModule("/src/services/architecturePlaybookService.ts");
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
    decidedAt: "2026-11-26T14:30:00.000Z",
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
  assert.equal(loaded["REQ-CB-302"].decidedAt, "2026-11-26T14:30:00.000Z");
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

test("executive report never presents another user's browser data and survives failing sources", async () => {
  storage.clear();
  approval.saveStoredApprovalDecision(decisionFor("REQ-CB-302"));
  let focusCalls = 0;
  const requested = [];
  const many = Array.from({ length: 9 }, (_, index) => feedbackEntry(`f${index}`, `2026-11-${String(index + 1).padStart(2, "0")}T10:00:00Z`));
  const data = await report.buildExecutiveReportData("collaborator", {
    currentUserId: "manager",
    collaboratorName: "Beto Lima",
    courseTitle: "Java SE",
    trail: reportTrail(),
    fetchFocusSeconds: async () => { focusCalls += 1; return 1; },
    fetchFeedbackHistory: async (userId) => { requested.push(userId); return many; },
  });
  assert.equal(data.isOwnData, false);
  assert.equal(focusCalls, 0);
  assert.deepEqual(requested, ["collaborator"]);
  for (const section of [data.studyTime, data.incidents, data.governance]) {
    assert.equal(section.available, false);
    assert.equal(section.data, null);
    assert.match(section.note, /não está disponível/);
  }
  assert.equal(data.collaborator.email, null);
  assert.equal(data.playbook.unlockedCount, 2);
  assert.equal(data.feedback.entries.length, report.REPORT_FEEDBACK_LIMIT);
  assert.equal(data.feedback.totalCount, 9);
  assert.equal(data.feedback.entries[0].id, "f8");

  const logged = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logged.push(args);
  try {
    const failing = await report.buildExecutiveReportData("u1", {
      currentUserId: "u1",
      collaboratorName: "Ana",
      courseTitle: "Java SE",
      trail: reportTrail(),
      fetchFocusSeconds: async () => { throw new Error("offline"); },
      fetchFeedbackHistory: async () => { throw new Error("offline"); },
    });
    assert.equal(failing.studyTime.available, false);
    assert.match(failing.studyTime.note, /tempo líquido/);
    assert.match(failing.feedback.unavailableReason, /mural/);
    assert.equal(failing.feedback.entries.length, 0);
    assert.equal(failing.governance.available, true);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(logged.length, 2);
  storage.clear();
});
