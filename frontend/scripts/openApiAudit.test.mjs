import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
  key(index) { return [...this.values.keys()][index] ?? null; }
  get length() { return this.values.size; }
}

globalThis.window = {
  localStorage: new MemoryStorage(),
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = { addEventListener() {}, visibilityState: "visible" };

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const governance = await vite.ssrLoadModule("/src/services/apiGovernanceService.ts");
const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
const { default: OpenApiAuditLab } = await vite.ssrLoadModule("/src/pages/ApiGovernance/OpenApiAuditLab.tsx");
test.after(() => vite.close());

const validYaml = `openapi: "3.1.0"
info:
  title: Catálogo
  version: "1.0.0"
servers:
  - url: /api/v1
paths:
  /products:
    parameters:
      - name: X-Correlation-Id
        in: header
        required: false
        schema:
          type: string
    get:
      responses:
        "200":
          description: OK
        "400":
          description: Bad request
          content:
            application/problem+json:
              schema:
                type: object
                properties:
                  type: { type: string }
                  title: { type: string }
                  status: { type: integer }
                  detail: { type: string }
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
security:
  - bearerAuth: []
`;

const declaration = (stylesheet, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return stylesheet.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};
const rgb = (hex) => [1, 3, 5].map((index) => {
  const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
const contrast = (foreground, background) => {
  const luminance = (hex) => {
    const [red, green, blue] = rgb(hex);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
};
const color = (css, property) => css.match(new RegExp(`${property}:\\s*(#[\\da-fA-F]{6})`))?.[1];

test("YAML and JSON OpenAPI contracts can pass every governance rule", () => {
  const yamlResult = governance.auditOpenApiSource(validYaml);
  const jsonResult = governance.auditOpenApiSource(JSON.stringify({
    openapi: "3.1.0",
    info: { title: "Catálogo JSON", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
    paths: {
      "/products": {
        parameters: [{ name: "X-Correlation-Id", in: "header", schema: { type: "string" } }],
        get: {
          responses: {
            "200": { description: "OK" },
            "400": { description: "Bad request", content: { "application/problem+json": { schema: { properties: {
              type: { type: "string" }, title: { type: "string" }, status: { type: "integer" }, detail: { type: "string" },
            } } } } },
          },
        },
      },
    },
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
    security: [{ bearerAuth: [] }],
  }));

  assert.equal(yamlResult.status, "audited");
  assert.equal(yamlResult.score, 100);
  assert.equal(yamlResult.errors + yamlResult.warnings, 0);
  assert.equal(jsonResult.score, 100);
  assert.equal(jsonResult.title, "Catálogo JSON");
  assert.ok(yamlResult.findings.every((finding) => finding.compliant && finding.level === "good-practice"));

  const catalogExample = governance.auditOpenApiSource(governance.API_GOVERNANCE_CONTRACTS[0].yaml);
  assert.equal(catalogExample.status, "audited", "the load-example action uses a parseable OpenAPI contract");
});

test("valid contracts surface actionable warnings and governance errors", () => {
  const warning = governance.auditOpenApiSource(`openapi: "3.1.0"
info: { title: Exemplo, version: "1.0" }
servers: [{ url: /api/v1 }]
paths:
  /products:
    get:
      responses: { "200": { description: OK } }
components:
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer }
security: [{ bearerAuth: [] }]
`);
  const errors = governance.auditOpenApiSource(`openapi: "3.1.0"
info: { title: Exemplo, version: "1.0" }
paths:
  /v1/searchProducts:
    get:
      responses: { "200": { description: OK } }
`);

  assert.equal(warning.status, "audited");
  assert.equal(warning.warnings, 2);
  assert.ok(warning.findings.find((finding) => finding.id === "correlation").how.includes("X-Correlation-Id"));
  assert.ok(warning.findings.find((finding) => finding.id === "problemDetails").example.includes("application/problem+json"));
  assert.equal(errors.errors, 2);
  assert.ok(errors.findings.filter((finding) => !finding.compliant).every((finding) => finding.what && finding.why && finding.how));
  assert.ok(errors.findings.find((finding) => finding.id === "rest").example);
});

test("empty, malformed YAML/JSON and structurally invalid contracts have explicit states", () => {
  assert.equal(governance.auditOpenApiSource("  \n").status, "empty");
  assert.equal(governance.auditOpenApiSource('openapi: "3.1.0"\npaths: [').status, "invalid-syntax");
  assert.equal(governance.auditOpenApiSource('{"openapi":').status, "invalid-syntax");
  assert.equal(governance.auditOpenApiSource('{"openapi":"2.0","info":{},"paths":{}}').status, "invalid-contract");
  assert.equal(governance.auditOpenApiSource("").findings.length, 0);
});

test("custom audit history persists per account without storing pasted contract text", () => {
  const storage = window.localStorage;
  const account = (id) => ({ id, role: "STUDENT", createdBy: "admin" });
  ownership.bindLocalDataToUser(account("learner-a"), storage);
  const resultA = governance.auditOpenApiSource(validYaml);
  governance.recordOpenApiAuditHistory(resultA, new Date("2026-03-01T10:00:00.000Z"));

  assert.equal(governance.loadOpenApiAuditHistory()[0].contractTitle, "Catálogo");
  assert.equal(storage.getItem(governance.OPENAPI_AUDIT_HISTORY_KEY).includes("X-Correlation-Id"), false);

  ownership.bindLocalDataToUser(account("learner-b"), storage);
  assert.deepEqual(governance.loadOpenApiAuditHistory(), []);
  const resultB = governance.auditOpenApiSource(validYaml.replace("Catálogo", "Outra conta"));
  governance.recordOpenApiAuditHistory(resultB, new Date("2026-03-02T10:00:00.000Z"));
  assert.equal(governance.loadOpenApiAuditHistory()[0].contractTitle, "Outra conta");

  ownership.bindLocalDataToUser(account("learner-a"), storage);
  assert.equal(governance.loadOpenApiAuditHistory()[0].contractTitle, "Catálogo");
  assert.equal(governance.loadOpenApiAuditHistory()[0].auditedAt, "2026-03-01T10:00:00.000Z");
});

test("the audit page exposes paste, reset, example, focused results and user-owned history", () => {
  const html = renderToStaticMarkup(createElement(
    MemoryRouter,
    null,
    createElement(OpenApiAuditLab),
  ));

  assert.match(html, /Contrato OpenAPI \(YAML ou JSON\)/);
  assert.match(html, /Carregar exemplo/);
  assert.match(html, /Auditar contrato/);
  assert.match(html, /Histórico recente/);
  assert.match(html, /O conteúdo dos contratos não é armazenado/);
  const source = readFileSync(new URL("../src/pages/ApiGovernance/OpenApiAuditLab.tsx", import.meta.url), "utf8");
  assert.match(source, /customResultRef\.current\?\.focus\(\)/);
  assert.match(source, /tabIndex=\{-1\}/);
});

test("the audit remains responsive and its severity and code colors meet WCAG AA in both themes", () => {
  const index = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
  const corporate = readFileSync(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8");
  const scoped = 'html[data-theme-preview="bahia-corporate"] ';

  assert.match(index, /@media \(max-width: 820px\) \{\s*\.openapi-lab__layout \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(index, /\.openapi-lab__source \{[^}]*width: 100%;[^}]*max-width: 100%;/);
  assert.match(index, /\.openapi-lab__custom-actions \.btn \{ min-height: 44px; \}/);
  assert.match(index, /\.accessible-code-block__toolbar \.btn \{\s*min-width: 44px;\s*min-height: 44px;/);

  for (const severity of ["error", "warning", "good-practice"]) {
    const selector = `.openapi-audit-finding__level--${severity}`;
    const dark = declaration(index, selector);
    const light = declaration(corporate, `${scoped}${selector}`);
    assert.ok(contrast(color(dark, "color"), color(dark, "background")) >= 4.5, `${severity} dark-theme badge`);
    assert.ok(contrast(color(light, "color"), color(light, "background")) >= 4.5, `${severity} corporate-theme badge`);
  }

  for (const stylesheet of [index, corporate]) {
    const declarations = declaration(stylesheet, ".openapi-audit-finding pre");
    assert.ok(contrast(color(declarations, "color"), color(declarations, "background")) >= 4.5, "audit example code");
  }

  for (const [stylesheet, lightTheme] of [[index, false], [corporate, true]]) {
    const scope = lightTheme ? 'html[data-theme-preview="bahia-corporate"] ' : "";
    const block = declaration(stylesheet, `${scope}.openapi-yaml`);
    const surface = color(block, "background");
    assert.ok(contrast(color(block, "color"), surface) >= 4.5, "code text");
    for (const selector of [".openapi-yaml__key", ".openapi-yaml__value"]) {
      assert.ok(contrast(color(declaration(stylesheet, `${scope}${selector}`), "color"), surface) >= 4.5, `${selector} syntax color`);
    }

    const errorSurface = color(declaration(stylesheet, `${scope}.openapi-yaml__line--error`), "background");
    assert.ok(contrast(color(declaration(stylesheet, `${scope}.openapi-yaml__finding`), "color"), errorSurface) >= 4.5, "inline finding text");
  }
});
