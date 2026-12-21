import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import test from "node:test";
import { createServer } from "vite";

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const navigation = await vite.ssrLoadModule("/src/pages/ApiGovernance/apiGovernanceNavigation.ts");
const { default: ApiGovernanceView } = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiGovernanceView.tsx");
const guide = await vite.ssrLoadModule("/src/services/apiInterpretationGuide.ts");
const { ApiGuideTopics } = await vite.ssrLoadModule("/src/pages/ApiGovernance/ApiGuideTopics.tsx");
const { themePreviewCss } = await vite.ssrLoadModule("/vite/themePreview.ts");
test.after(() => vite.close());

const renderAt = (entry) => renderToStaticMarkup(createElement(
  MemoryRouter,
  { initialEntries: [entry] },
  createElement(ApiGovernanceView),
));
const declarations = (stylesheet, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...stylesheet.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))]
    .map((match) => match[1])
    .join(";");
};
const hexProperty = (rules, property) => [...rules.matchAll(new RegExp(`${property}:\\s*(#[\\da-fA-F]{6})`, "g"))].at(-1)?.[1];
const contrast = (foreground, background) => {
  const luminance = (hex) => {
    const channel = (offset) => {
      const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
};

test("the guide is the default, audit selection is direct, and old section values fall back cleanly", () => {
  const guide = renderAt("/api-governance");
  const audit = renderAt("/api-governance?secao=audit");
  const oldSection = renderAt("/api-governance?secao=platform-internal");

  assert.match(guide, /aria-pressed="true">Guia prático/);
  assert.match(guide, /aria-pressed="false">Auditoria de especificações/);
  assert.match(guide, /Como interpretar uma API/);
  assert.doesNotMatch(guide, /Central de Auditoria OpenAPI/);
  assert.match(audit, /aria-pressed="true">Auditoria de especificações/);
  assert.match(audit, /Central de Auditoria OpenAPI/);
  assert.doesNotMatch(audit, /Como interpretar uma API/);
  assert.match(oldSection, /aria-pressed="true">Guia prático/);
  assert.match(oldSection, /Como interpretar uma API/);
  assert.equal(navigation.resolveGovernanceSection(null), "guide");
  assert.equal(navigation.resolveGovernanceSection("audit"), "audit");
  assert.equal(navigation.resolveGovernanceSection("platform-internal"), "guide");

  const normalized = navigation.normalizeGovernanceSearch(new URLSearchParams("secao=platform-internal&q=orders&limite=8"));
  assert.equal(normalized?.toString(), "q=orders&limite=8", "legacy section is removed while unrelated URL state is preserved");
  assert.equal(navigation.normalizeGovernanceSearch(new URLSearchParams("secao=audit")), null);
  assert.equal(navigation.normalizeGovernanceSearch(new URLSearchParams("q=orders")), null);
});

test("guide code examples meet WCAG AA in dark and Bahia Corporate themes", async () => {
  const index = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const corporateOverrides = await readFile(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8");
  const corporate = `${index}\n${themePreviewCss(index)}\n${corporateOverrides}`;
  const scope = 'html[data-theme-preview="bahia-corporate"] ';
  const codeBlocks = [
    { selector: ".api-guide__code pre", surface: ".api-guide__code" },
    { selector: ".api-guide-header__example", surface: ".api-guide-header__example" },
  ];

  for (const [theme, stylesheet] of [["dark", index], ["bahia-corporate", corporate]]) {
    for (const block of codeBlocks) {
      const selector = theme === "dark" ? block.selector : `${scope}${block.selector}`;
      const surfaceSelector = theme === "dark" ? block.surface : `${scope}${block.surface}`;
      const baseSelector = theme === "dark" ? selector : block.selector;
      const baseSurfaceSelector = theme === "dark" ? surfaceSelector : block.surface;
      const foreground = hexProperty(`${declarations(stylesheet, baseSelector)};${declarations(stylesheet, selector)}`, "color");
      const background = hexProperty(`${declarations(stylesheet, baseSurfaceSelector)};${declarations(stylesheet, surfaceSelector)}`, "background");
      assert.ok(foreground && background, `${theme}: ${block.selector} has explicit ink and surface`);
      assert.ok(contrast(foreground, background) >= 4.5, `${theme}: ${block.selector} contrast`);
    }

    const commentSelector = theme === "dark"
      ? ".api-guide-snippet__comment"
      : `${scope}.api-guide-snippet__comment`;
    const codeSurfaceSelector = theme === "dark" ? ".api-guide__code" : `${scope}.api-guide__code`;
    const commentBaseSelector = theme === "dark" ? commentSelector : ".api-guide-snippet__comment";
    const surfaceBaseSelector = theme === "dark" ? codeSurfaceSelector : ".api-guide__code";
    const comment = hexProperty(`${declarations(stylesheet, commentBaseSelector)};${declarations(stylesheet, commentSelector)}`, "color");
    const surface = hexProperty(`${declarations(stylesheet, surfaceBaseSelector)};${declarations(stylesheet, codeSurfaceSelector)}`, "background");
    assert.ok(contrast(comment, surface) >= 4.5, `${theme}: code comments remain legible`);
  }
});

test("guide layout stays fluid on narrow screens and retains large touch targets", async () => {
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");

  assert.match(styles, /\.api-guide\s*\{[^}]*min-width:\s*0/);
  assert.match(styles, /\.api-guide__exchange\s*\{[^}]*minmax\(min\(100%,\s*320px\),\s*1fr\)/);
  assert.match(styles, /\.api-guide-cards-grid\s*\{[^}]*min\(100%,\s*max\(260px/);
  assert.match(styles, /@media \(max-width: 820px\), \(pointer: coarse\) \{[\s\S]*?button,[\s\S]*?min-height:\s*44px/);
});

test("guide wording distinguishes PATCH idempotency and optional Problem Details fields", () => {
  const methodsTopic = renderToStaticMarkup(createElement(ApiGuideTopics));
  const patch = guide.HTTP_METHODS.find((item) => item.method === "PATCH");
  const problem = guide.RFC_7807_PROBLEM_DETAILS;

  assert.match(patch.idempotencyNote, /Não é idempotente por padrão/);
  assert.match(methodsTopic, /Não por padrão/);
  assert.match(problem.intro, /quando adotada/);
  assert.match(problem.fields.find((field) => field.name === "status").type, /opcional/);
  assert.match(problem.fields.find((field) => field.name === "detail").description, /sem expor detalhes internos/);
});
