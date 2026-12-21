import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const reports = await vite.ssrLoadModule("/src/services/reportExportService.ts");
test.after(() => vite.close());

function feedback(overrides = {}) {
  return {
    id: "feedback-id",
    studentId: "private-user-id",
    managerId: "private-manager-id",
    managerName: "Gestor",
    goal: "Meta confidencial",
    notes: "Anotação confidencial",
    studentReply: "Resposta confidencial",
    studentAckAt: null,
    sprintTag: "Sprint",
    feedbackType: "ONE_ON_ONE",
    status: "ACTIVE",
    alignmentStatus: "NOVO",
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    ...overrides,
  };
}

async function reportData() {
  return reports.buildExecutiveReportData("user-1", {
    currentUserId: "user-1",
    collaboratorName: '=HYPERLINK("https://example.invalid")',
    courseTitle: 'Trilha Java, "Avançada"\n2025',
    now: new Date("2025-02-01T12:00:00.000Z"),
    trail: {
      progressPercent: 999,
      completedLessons: 7,
      totalLessons: 6,
      completedModules: 1,
      totalModules: 1,
      exerciseMasteryPercent: 120,
      modules: [{ id: "raw-module-id", title: "@SUM(A1:A2)", completed: 8, total: 4, percent: -1 }],
    },
    fetchFocusSeconds: async () => 3600,
    fetchVideoSeconds: () => 420,
    fetchGovernanceMetrics: async () => ({
      audits: { auditedCount: 2, totalCount: 3, accuracyPercent: 67 },
      incidents: {
        resolvedCount: 4,
        totalCount: 5,
        firstAttemptAccuracyPercent: 80,
        streak: null,
      },
      activities: null,
      source: "server",
    }),
    feedbackHistory: [feedback()],
  });
}

test("executive report clamps metrics and serializes only approved report fields", async () => {
  const data = await reportData();
  const payload = reports.buildExecutiveReportExport(data);

  assert.equal(data.trail.completedLessons, 6);
  assert.equal(data.trail.progressPercent, 100);
  assert.equal(data.trail.exerciseMasteryPercent, 100);
  assert.equal(data.trail.modules[0].completed, 4);
  assert.equal(data.trail.modules[0].percent, 100);
  assert.equal(data.videoStudyTime.data.seconds, 420);
  assert.equal(payload.focusSeconds, 3600);
  assert.equal(payload.videoSeconds, 420);
  assert.equal(payload.incidentsResolved, 4);
  assert.equal(payload.auditsCompleted, 2);

  const json = reports.serializeExecutiveReportJson(data);
  for (const omitted of [
    "userId",
    "studentId",
    "managerId",
    "email",
    "password",
    "Anotação confidencial",
    "Resposta confidencial",
    "Meta confidencial",
  ]) {
    assert.ok(!json.includes(omitted), `unexpected exported field: ${omitted}`);
  }
});

test("CSV quotes delimiters and line breaks and protects formula-leading user content", async () => {
  const data = await reportData();
  const csv = reports.serializeExecutiveReportCsv(data);
  const courseRow = csv.split("\r\n")[3];

  assert.ok(courseRow.startsWith('"Trilha","Trilha Java, ""Avançada""\n2025"'));
  assert.ok(csv.includes(`"Colaborador","'=HYPERLINK(""https://example.invalid"")"`));
  assert.ok(csv.includes(`"Módulo: @SUM(A1:A2)"`));
  assert.ok(csv.includes('"4/4 aulas (100%)"'));
  assert.ok(!csv.includes("Anotação confidencial"));

  for (const prefix of ["=", "+", "-", "@"]) {
    const unsafe = {
      ...data,
      collaborator: { name: `${prefix}1+1` },
    };
    assert.ok(
      reports.serializeExecutiveReportCsv(unsafe).includes(`"Colaborador","'${prefix}1+1"`),
      `CSV formula prefix ${prefix} is neutralized`,
    );
  }
});

test("zero and invalid durations are reported as missing rather than zero activity", () => {
  assert.equal(reports.formatStudyDuration(0), "Sem tempo registrado");
  assert.equal(reports.formatStudyDuration(Number.NaN), "Sem tempo registrado");
});

test("unavailable focus and governance remain unavailable in report exports", async () => {
  const data = await reports.buildExecutiveReportData("other-user", {
    currentUserId: "current-user",
    collaboratorName: "Colaborador",
    courseTitle: "Trilha Java",
    now: new Date("2025-02-01T12:00:00.000Z"),
    trail: {
      progressPercent: 0,
      completedLessons: 0,
      totalLessons: 0,
      completedModules: 0,
      totalModules: 0,
      exerciseMasteryPercent: null,
      modules: [],
    },
    fetchGovernanceMetrics: async () => {
      throw new Error("unavailable");
    },
    feedbackHistory: [],
  });
  const payload = reports.buildExecutiveReportExport(data);

  assert.equal(data.studyTime.available, false);
  assert.equal(data.videoStudyTime.available, false);
  assert.equal(data.governance.available, false);
  assert.equal(payload.focusSeconds, null);
  assert.equal(payload.videoSeconds, null);
  assert.equal(payload.auditsCompleted, null);
  assert.equal(payload.exerciseAccuracyPercent, null);
});

test("non-finite focus and video durations are unavailable rather than exported as zero", async () => {
  const data = await reports.buildExecutiveReportData("user-1", {
    currentUserId: "user-1",
    collaboratorName: "Colaborador",
    courseTitle: "Trilha Java",
    trail: {
      progressPercent: 0,
      completedLessons: 0,
      totalLessons: 0,
      completedModules: 0,
      totalModules: 0,
      exerciseMasteryPercent: null,
      modules: [],
    },
    fetchFocusSeconds: async () => Number.NaN,
    fetchVideoSeconds: () => Number.POSITIVE_INFINITY,
    fetchGovernanceMetrics: async () => ({
      audits: { auditedCount: 0, totalCount: 0 },
      incidents: { resolvedCount: 0, totalCount: 0, streak: null },
      source: "server",
    }),
    feedbackHistory: [],
  });

  assert.equal(data.studyTime.available, false);
  assert.equal(data.videoStudyTime.available, false);
  assert.equal(reports.buildExecutiveReportExport(data).focusSeconds, null);
  assert.equal(reports.buildExecutiveReportExport(data).videoSeconds, null);
});

test("the executive and global analytics views do not expose private text or raw storage keys", async () => {
  const executive = await readFile(new URL("../src/pages/Manager/ExecutiveReport.tsx", import.meta.url), "utf8");
  const manager = await readFile(new URL("../src/pages/Manager/ManagerView.tsx", import.meta.url), "utf8");
  const platformAnalytics = await readFile(new URL("../src/pages/PlatformAnalytics/PlatformAnalytics.tsx", import.meta.url), "utf8");
  const analytics = await readFile(new URL("../src/pages/Analytics/Analytics.tsx", import.meta.url), "utf8");

  assert.ok(!executive.includes("collaborator.email"));
  assert.ok(!executive.includes("entry.notes"));
  assert.ok(!executive.includes("entry.studentReply"));
  assert.ok(manager.includes('role="status" aria-live="polite"'));
  assert.ok(manager.includes('handleExportReport("csv")'));
  assert.ok(manager.includes('handleExportReport("json")'));
  assert.ok(!platformAnalytics.includes("<code>{table}</code>"));
  assert.ok(!analytics.includes('label: "Contratos OpenAPI"'));
});

test("analytics, manager actions and global metrics tables have narrow-screen layouts", async () => {
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");

  assert.match(styles, /\.analytics-dashboard\s*\{[^}]*min-width:\s*0/);
  assert.match(styles, /@media \(max-width: 1000px\)\s*\{[\s\S]*?\.analytics-kpi-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(styles, /@media \(max-width: 700px\)\s*\{[\s\S]*?\.analytics-modules-grid,[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(styles, /\.manager-hero__actions\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(styles, /\.manager-hero__actions \.btn\s*\{[^}]*min-height:\s*44px[^}]*max-width:\s*100%/);
  assert.match(styles, /\.pa-rows\s*\{[^}]*min-width:\s*0[^}]*table-layout:\s*fixed/);
  assert.match(styles, /\.pa-rows td\s*\{[^}]*width:\s*80px/);
});

test("frontend source has no references to the retired internal platform", async () => {
  const sourceRoot = new URL("../src/", import.meta.url);
  const forbidden = /Plataforma Interna|InternalPlatform|GatewayStudio|TrafficSimulator|ApiApprovalInbox|internal-platform|gateway-studio|approval-inbox|gateway studio|traffic simulator/i;

  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const path = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, directory);
      if (entry.isDirectory()) {
        files.push(...await visit(path));
      } else if (/\.(tsx?|css)$/.test(entry.name)) {
        files.push(path);
      }
    }
    return files;
  }

  const files = await visit(sourceRoot);
  for (const path of files) {
    const contents = await readFile(path, "utf8");
    assert.ok(!forbidden.test(contents), `retired platform reference found in ${path.pathname}`);
  }
});
