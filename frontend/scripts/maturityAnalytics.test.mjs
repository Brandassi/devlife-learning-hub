import assert from "node:assert/strict";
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
const maturity = await vite.ssrLoadModule("/src/services/maturityAnalyticsService.ts");
test.after(() => vite.close());

function governance(overrides = {}) {
  return {
    audits: { auditedCount: 4, totalCount: 4 },
    incidents: { resolvedCount: 12, totalCount: 12, streak: null },
    source: "server",
    ...overrides,
  };
}

function input(overrides = {}) {
  return {
    lessons: { completed: 10, total: 40 },
    exercises: { correct: 3, total: 40 },
    focusSeconds: 3600,
    playbook: { unlocked: 5, total: 10 },
    governance: governance({
      audits: { auditedCount: 1, totalCount: 4 },
      incidents: { resolvedCount: 6, totalCount: 12, streak: null },
    }),
    streakDays: 3,
    ...overrides,
  };
}

test("ratios are rounded, bounded and never divide by zero", () => {
  assert.deepEqual(maturity.toRatio(5, 9), { done: 5, total: 9, percent: 56 });
  assert.deepEqual(maturity.toRatio(0, 0), { done: 0, total: 0, percent: 0 });
  assert.deepEqual(maturity.toRatio(15, 12), { done: 12, total: 12, percent: 100 });
  assert.deepEqual(maturity.toRatio(-2, 12), { done: 0, total: 12, percent: 0 });
  assert.deepEqual(maturity.toRatio(Number.NaN, Number.NaN), { done: 0, total: 0, percent: 0 });
});

test("the overview carries the numbers of every dimension and the global index is their mean", () => {
  const overview = maturity.buildMaturityOverview(input());

  assert.equal(overview.playbook.done, 5);
  assert.equal(overview.playbook.total, 10);
  assert.equal(overview.incidents.done, 6);
  assert.equal(overview.incidents.total, 12);
  assert.equal(overview.audits.done, 1);
  assert.equal(overview.audits.total, 4);
  assert.equal(overview.streakDays, 3);
  assert.equal(overview.exercises.done, 3);
  assert.equal(overview.focusSeconds, 3600);
  // Four dimensions, with lessons and exercises weighted equally in the trail.
  assert.equal(overview.trailPercent, 17);
  assert.equal(overview.globalPercent, Math.round(((25 + 8) / 2 + 50 + 50 + 25) / 4));
  assert.equal(overview.governanceAvailable, true);
  assert.equal(overview.governanceSource, "server");
});

test("without governance numbers the overview says so instead of showing zeros as results", () => {
  const overview = maturity.buildMaturityOverview(input({ governance: null, streakDays: 0 }));

  assert.equal(overview.governanceAvailable, false);
  assert.equal(overview.governanceSource, null);
  assert.ok(overview.badges.some((badge) => badge.id === "offline"));
  assert.ok(!overview.badges.some((badge) => badge.id === "streak"));
});

test("empty, invalid and partial input never produces NaN or negative metrics", () => {
  const empty = maturity.buildMaturityOverview(input({
    lessons: { completed: 0, total: 0 },
    exercises: { correct: 0, total: 0 },
    focusSeconds: Number.NaN,
    playbook: { unlocked: 0, total: 0 },
    governance: governance({
      audits: { auditedCount: -2, totalCount: 0 },
      incidents: { resolvedCount: 0, totalCount: -1, streak: null },
    }),
    streakDays: Number.NaN,
  }));

  assert.equal(empty.globalPercent, 0);
  assert.equal(empty.focusSeconds, 0);
  assert.equal(empty.streakDays, 0);
  assert.equal(empty.audits.percent, 0);
  assert.equal(empty.incidents.percent, 0);
  assert.ok(Number.isFinite(empty.globalPercent));
});

test("badges follow what was reached", () => {
  const complete = maturity.buildMaturityOverview(input({
    lessons: { completed: 40, total: 40 },
    exercises: { correct: 40, total: 40 },
    playbook: { unlocked: 10, total: 10 },
    governance: governance(),
    streakDays: 1,
  }));
  const ids = complete.badges.map((badge) => badge.id);

  for (const id of ["trail", "playbook", "war-room", "governance", "streak", "synced"]) {
    assert.ok(ids.includes(id), id);
  }

  assert.equal(complete.globalPercent, 100);
  assert.equal(complete.badges.find((badge) => badge.id === "streak").label, "Sequência de 1 dia");

  const partial = maturity.buildMaturityOverview(input({ governance: governance({ source: "local" }) }));

  assert.ok(partial.badges.some((badge) => badge.id === "local"));
  assert.equal(partial.badges.find((badge) => badge.id === "trail").label, "Trilha em andamento");
});

test("days are written in the singular and the plural, and the competencies are the seven homologated ones", () => {
  assert.equal(maturity.formatDays(0), "0 dias");
  assert.equal(maturity.formatDays(1), "1 dia");
  assert.equal(maturity.formatDays(12), "12 dias");
  assert.deepEqual([...maturity.PRACTICAL_COMPETENCIES], [
    "Kebab-case",
    "RFC 7807 (Problem Details)",
    "Timeouts de Upstream (3000ms)",
    "Credenciais OAuth2/mTLS",
    "Idempotência",
    "BigDecimal em Cálculos Financeiros",
    "PreparedStatement contra SQL Injection",
  ]);
});
