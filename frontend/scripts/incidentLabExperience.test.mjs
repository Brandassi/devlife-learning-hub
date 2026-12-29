import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map();
const mockStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
};
globalThis.localStorage = mockStorage;
globalThis.window = {
  localStorage: mockStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  requestAnimationFrame: () => 0,
  matchMedia: () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
};
globalThis.document = {
  visibilityState: "visible",
  addEventListener: () => {},
  removeEventListener: () => {},
  getElementById: () => null,
};

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vite = await createServer({
  root: frontendRoot,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

const incidents = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
const { default: IncidentLabView } = await vite.ssrLoadModule(
  "/src/pages/IncidentLab/IncidentLabView.tsx",
);

test.after(() => vite.close());

function renderIncidentRoute(entry) {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [entry] },
      React.createElement(IncidentLabView),
    ),
  );
}

test("Passo 4.1 — IncidentLab modularized into 7 focused components and h1 precedes every h2 in DOM", async () => {
  const componentsDir = path.join(frontendRoot, "src/pages/IncidentLab/components");
  const files = await readdir(componentsDir);

  const requiredComponents = [
    "IncidentCommandBar.tsx",
    "IncidentQueueSidebar.tsx",
    "IncidentTelemetryStrip.tsx",
    "IncidentLogViewer.tsx",
    "IncidentHttpInspector.tsx",
    "IncidentDiagnosisPanel.tsx",
    "IncidentPostMortem.tsx",
  ];
  for (const name of requiredComponents) {
    assert.ok(files.includes(name), `Missing modular component ${name}`);
  }

  storage.clear();
  incidents.refreshIncidentResolutions();
  const html = renderIncidentRoute("/incidents");

  const h1Index = html.indexOf("<h1");
  const firstH2Index = html.indexOf("<h2");
  assert.ok(h1Index !== -1, "IncidentLab must render an <h1>");
  assert.ok(firstH2Index !== -1, "IncidentLab must render an <h2> for the active incident");
  assert.ok(
    h1Index < firstH2Index,
    `Expected <h1> (${h1Index}) to appear before first <h2> (${firstH2Index})`,
  );
});

test("Passo 4.2 — Zero spoilers before confirming diagnosis; full Post-Mortem revealed after root cause", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();

  const scenario = incidents.getIncidentScenarios()[0];
  const beforeHtml = renderIncidentRoute(`/incidents?incidente=${scenario.id}`);

  assert.doesNotMatch(
    beforeHtml,
    /incident-log-line--culprit/,
    "Culprit line must NOT be highlighted before confirming diagnosis",
  );
  assert.doesNotMatch(
    beforeHtml,
    /Linha Causadora/,
    "Linha Causadora badge must NOT appear before confirming diagnosis",
  );
  assert.doesNotMatch(
    beforeHtml,
    /incident-governance/,
    "Governance rule must remain hidden during active investigation",
  );
  assert.doesNotMatch(
    beforeHtml,
    /Onde Aprender a Teoria/,
    "Learning theory spoiler links must remain hidden during active investigation",
  );
  assert.doesNotMatch(
    beforeHtml,
    /Hotfix Recomendado para Produção/,
    "Hotfix must remain hidden before confirming root cause",
  );
  assert.match(beforeHtml, /Em investigação/);

  const wrongOption = scenario.options.find((opt) => !opt.isRootCause);
  assert.ok(wrongOption);
  incidents.recordIncidentDiagnosis(scenario.id, wrongOption.id);
  const afterWrongHtml = renderIncidentRoute(`/incidents?incidente=${scenario.id}`);
  assert.doesNotMatch(
    afterWrongHtml,
    /incident-log-line--culprit/,
    "Wrong stored attempt must still keep culprit line unrevealed",
  );

  const rootCauseOption = scenario.options.find((opt) => opt.isRootCause);
  assert.ok(rootCauseOption);
  incidents.recordIncidentDiagnosis(scenario.id, rootCauseOption.id);
  const afterResolvedHtml = renderIncidentRoute(`/incidents?incidente=${scenario.id}`);

  assert.match(
    afterResolvedHtml,
    /incident-log-line--culprit/,
    "Culprit line must light up once root cause is confirmed",
  );
  assert.match(afterResolvedHtml, /Linha Causadora/);
  assert.match(afterResolvedHtml, /incident-postmortem/);
  assert.match(afterResolvedHtml, /Hotfix Recomendado para Produção/);
  assert.match(afterResolvedHtml, /Regra de Governança Aplicada/);
  assert.match(afterResolvedHtml, /Onde Aprender a Teoria/);
  assert.match(afterResolvedHtml, /Ver capítulo no Playbook/);

  const css = await readFile(path.join(frontendRoot, "src/index.css"), "utf8");
  assert.match(
    css,
    /\.incident-postmortem:focus[\s\S]*?outline:\s*none/,
    "Post-Mortem programmatic focus target must suppress ghost outline",
  );
});

test("Passo 4.3 — HTTP Inspector renders WAI-ARIA tablist (Request | Response | Headers | Payload) instead of details stack", () => {
  storage.clear();
  incidents.refreshIncidentResolutions();

  const html = renderIncidentRoute("/incidents?incidente=inc-cb-101");
  assert.doesNotMatch(html, /<details[^>]*class="incident-payload"/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>Request<\/button>/);
  assert.match(html, /role="tab"[^>]*aria-selected="false"[^>]*>Response<\/button>/);
  assert.match(html, /role="tab"[^>]*aria-selected="false"[^>]*>Headers<\/button>/);
  assert.match(html, /role="tab"[^>]*aria-selected="false"[^>]*>Payload<\/button>/);
  assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 1);
});

test("Passo 4.4 — Mobile queue/detail sync without ghost aria-pressed, no desktop double scroll, and zero INTERMEDIÁRIO dead code", async () => {
  storage.clear();
  incidents.refreshIncidentResolutions();

  const listModeHtml = renderIncidentRoute("/incidents");
  assert.match(listModeHtml, /incident-master-detail--list/);
  assert.doesNotMatch(
    listModeHtml,
    /class="incident-ticket-btn[^"]*"[^>]*aria-pressed="true"/,
    "Unselected queue list must not mark any ticket aria-pressed=true",
  );
  assert.doesNotMatch(
    listModeHtml,
    /id="incident-severity-help"/,
    "Severity SLA wall of text must stay collapsed behind ? popover by default",
  );
  assert.match(listModeHtml, /aria-controls="incident-severity-help"/);

  const invalidParamHtml = renderIncidentRoute("/incidents?incidente=nao-existe");
  assert.match(
    invalidParamHtml,
    /incident-master-detail--list/,
    "Invalid ?incidente= param must fall back to list mode on mobile instead of trapping user",
  );

  const totalCount = incidents.getIncidentScenarios().length;
  const detailModeHtml = renderIncidentRoute("/incidents?incidente=inc-cb-101");
  assert.match(detailModeHtml, /incident-master-detail--detail/);
  assert.equal(
    (detailModeHtml.match(/class="incident-ticket-btn[^"]*"[^>]*aria-pressed="true"/g) ?? [])
      .length,
    1,
  );
  assert.match(detailModeHtml, new RegExp(`← Voltar para fila \\(${totalCount}\\)`));

  const css = await readFile(path.join(frontendRoot, "src/index.css"), "utf8");
  const sidebarGridRule = css.match(/\.incident-sidebar\s+\.incident-tickets-grid\s*\{([^}]*)\}/);
  assert.ok(sidebarGridRule, "Expected .incident-sidebar .incident-tickets-grid rule");
  assert.doesNotMatch(sidebarGridRule[1], /overflow-y:\s*auto|max-height/);

  const sourcesToCheck = [
    path.join(frontendRoot, "src/pages/IncidentLab/IncidentLabView.tsx"),
    path.join(frontendRoot, "src/services/incidentLabService.ts"),
    ...(await readdir(path.join(frontendRoot, "src/pages/IncidentLab/components"))).map((file) =>
      path.join(frontendRoot, "src/pages/IncidentLab/components", file),
    ),
  ];
  for (const filePath of sourcesToCheck) {
    const content = await readFile(filePath, "utf8");
    assert.doesNotMatch(
      content,
      /INTERMEDIÁRIO/,
      `Dead level "INTERMEDIÁRIO" must not remain in ${path.relative(frontendRoot, filePath)}`,
    );
  }
});
