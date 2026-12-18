import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

// The preview theme (Sprint 28.5 sandbox): what the generated half may and may not do, and whether the palette is readable.

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({ root, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
const { themePreviewCss, mapColors } = await vite.ssrLoadModule("/vite/themePreview.ts");

test.after(() => vite.close());

const SCOPE = 'html[data-theme-preview="bahia-corporate"]';
const index = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const tokens = readFileSync(new URL("../src/theme/bahiaCorporate.css", import.meta.url), "utf8");

test("dark surfaces become light tokens; white ink becomes slate; the blue accent becomes the brand blue", () => {
  assert.equal(mapColors("background", "#131316"), "var(--bg-surface)");
  assert.equal(mapColors("background", "#0A0A0C"), "var(--bg-app)");
  assert.equal(mapColors("border", "1px solid rgba(255, 255, 255, 0.08)"), "1px solid rgba(15, 23, 42, 0.092)");
  assert.equal(mapColors("color", "rgba(255, 255, 255, 0.5)"), "rgba(15, 23, 42, 0.5)", "text keeps its strength");
  assert.equal(mapColors("color", "#FFFFFF"), "var(--text-primary)");
  assert.equal(mapColors("background", "rgba(10, 132, 255, 0.12)"), "rgba(0, 56, 209, 0.12)");
  assert.equal(mapColors("box-shadow", "0 24px 80px rgba(0, 0, 0, 0.5)"), "0 24px 80px rgba(15, 23, 42, 0.15)", "a deep black shadow becomes a soft one");
  assert.equal(mapColors("background", "rgba(24, 24, 28, 0.72)"), "rgba(255, 255, 255, 0.8)", "dark glass becomes white glass");
  assert.equal(mapColors("margin", "0 auto"), "0 auto", "values without colours are left alone");
});

test("only changed declarations come out, scoped, inside the same media query; keyframes, custom-property tokens and plain rules are left out", () => {
  const css = themePreviewCss(`
    :root { --text-primary: #F5F5F7; color: #F5F5F7; }
    .a, .b:hover { background: #1A1A1F; margin: 0; }
    .plain { margin: 0; color: var(--text-primary); }
    @keyframes spin { from { color: #FFFFFF; } }
    @media (max-width: 720px) { .m { border-color: rgba(255, 255, 255, 0.1); } }
  `);

  assert.ok(css.includes(`${SCOPE} {\n    color: var(--text-primary)`) || css.includes(`${SCOPE} {`), "the page rule is kept, as the scope itself");
  assert.ok(!css.includes("--text-primary: #F5F5F7"), "the page tokens are the hand-written file's job");
  assert.ok(css.includes(`${SCOPE} .a`) && css.includes(`${SCOPE} .b:hover`), "every selector of a list is scoped");
  assert.ok(!css.includes("margin"), "unchanged declarations are not repeated");
  assert.ok(!css.includes(".plain"), "an untouched rule is not emitted");
  assert.ok(!css.includes("spin"), "keyframes are not restyled");
  assert.match(css, /@media \(max-width: 720px\) \{[^@]*\.m/, "media queries are kept around their rules");
});

test("the real stylesheet: every emitted selector is scoped, and no dark literal survives in the output", () => {
  const css = themePreviewCss(index);
  const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((match) => match[2].trim()).filter(Boolean);

  assert.ok(selectors.length > 100, `expected a full rewrite, got ${selectors.length} rules`);

  for (const list of selectors) {
    for (const selector of list.split(",")) {
      assert.ok(selector.trim().startsWith(SCOPE), `not scoped: ${selector.trim().slice(0, 80)}`);
    }
  }

  for (const dark of ["#0A0A0C", "#131316", "#1A1A1F", "#0E0E11", "#0F0F12", "#17171B", "#222228", "#0A84FF", "rgba(10, 132, 255"]) {
    assert.ok(!css.toUpperCase().includes(dark.toUpperCase()), `${dark} survived`);
  }

  assert.ok(css.length > 8_000 && css.length < 100_000, `size ${css.length}`);
});

// WCAG contrast ------------------------------------------------------------------------------------------------------

const token = (name) => tokens.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
const darkToken = (name) => index.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
const channel = (value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const rule = (stylesheet, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return stylesheet.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};
const resolvedColor = (value, getToken) =>
  value.startsWith("var(--") ? getToken(value.slice(6, -1)) : value;
const blend = (foreground, background, alpha) => {
  const foregroundChannels = [1, 3, 5].map((index) => parseInt(foreground.slice(index, index + 2), 16));
  const backgroundChannels = [1, 3, 5].map((index) => parseInt(background.slice(index, index + 2), 16));

  return `#${foregroundChannels.map((channel, index) => (
    Math.round(channel * alpha + backgroundChannels[index] * (1 - alpha)).toString(16).padStart(2, "0")
  )).join("")}`;
};
const backgroundOn = (declarations, surface) => {
  const value = declarations.match(/background:\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))/)?.[1];

  if (value?.startsWith("#")) {
    return value;
  }

  const color = value?.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  return color
    ? blend(`#${color.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`, surface, Number(color[4]))
    : surface;
};

test("the palette is readable: text meets WCAG AA (4.5:1) on every surface it is drawn on", () => {
  const pairs = [
    ["text-primary", "bg-app", 4.5], ["text-primary", "bg-surface", 4.5], ["text-primary", "bg-hover", 4.5],
    ["text-secondary", "bg-app", 4.5], ["text-secondary", "bg-surface", 4.5], ["text-secondary", "bg-chip", 4.5],
    ["text-tertiary", "bg-app", 4.5], ["text-tertiary", "bg-surface", 4.5],
    ["text-quiet", "bg-app", 4.5], ["text-quiet", "bg-surface", 4.5],
    ["brand-primary", "bg-surface", 4.5], ["brand-primary", "bg-app", 4.5], ["accent-text", "bg-chip", 4.5],
    ["success", "bg-surface", 4.5], ["warning", "bg-surface", 4.5], ["brand-accent", "bg-surface", 4.5],
  ];

  for (const [foreground, background, minimum] of pairs) {
    const ratio = contrast(token(foreground), token(background));

    assert.ok(ratio >= minimum, `${foreground} on ${background} is ${ratio.toFixed(2)}:1 (needs ${minimum}:1)`);
  }
});

test("next-lesson and saved-note text meet AA in both themes", () => {
  for (const selector of [
    ".home-lesson-row__body > span",
    ".resume-card__meta",
    ".study-notes-saved",
  ]) {
    assert.match(rule(index, selector), /color:\s*var\(--text-secondary\)/);
  }

  assert.ok(contrast(darkToken("text-secondary"), "#131316") >= 4.5, "dark-theme secondary text");
  assert.ok(contrast(token("text-secondary"), "#FFFFFF") >= 4.5, "light-theme secondary text");
  assert.ok(!/opacity:\s*0\.[0-9]+/.test(rule(index, ".study-notes-saved")), "saved status is not faded");
});

test("incident severity badges meet AA on normal and selected cards in both themes", () => {
  const darkBase = "#131316";
  const darkSelected = blend("#0A84FF", darkBase, 0.1);
  const lightSurfaces = ["#FFFFFF", "#EEF3FF"];

  for (const severity of ["critical", "high", "medium"]) {
    const selector = `.incident-severity--${severity}`;
    const darkDeclarations = rule(index, selector);
    const lightDeclarations = rule(tokens, `${SCOPE} ${selector}`);
    const darkForeground = darkDeclarations.match(/color:\s*(#[0-9A-Fa-f]{6})/)?.[1];
    const lightValue = lightDeclarations.match(/color:\s*(#[0-9A-Fa-f]{6}|var\(--[\w-]+\))/)?.[1];
    const lightForeground = lightValue ? resolvedColor(lightValue, token) : undefined;

    assert.ok(darkForeground, `${selector} defines a dark-theme text color`);
    assert.ok(lightForeground, `${selector} defines a light-theme text color`);

    for (const surface of [darkBase, darkSelected]) {
      assert.ok(contrast(darkForeground, backgroundOn(darkDeclarations, surface)) >= 4.5, `${selector} on dark ${surface}`);
    }

    for (const surface of lightSurfaces) {
      assert.ok(contrast(lightForeground, backgroundOn(lightDeclarations, surface)) >= 4.5, `${selector} on light ${surface}`);
    }
  }
});

test("buttons: white text on the brand red and on the brand blue meets AA", () => {
  assert.ok(contrast("#FFFFFF", token("brand-accent")) >= 4.5, "white on the red CTA");
  assert.ok(contrast("#FFFFFF", token("brand-primary")) >= 4.5, "white on the blue");
  assert.ok(contrast("#FFFFFF", "#C8141F") >= 4.5, "white on the red's hover");
});

test("the yellow is a detail, never text: it is not used as a text colour anywhere in the theme", () => {
  assert.ok(!/(^|[^-])color:\s*var\(--brand-subtle\)/.test(tokens));
  assert.ok(contrast(token("brand-subtle"), token("bg-surface")) < 3, "as expected, the yellow could not carry text on white");
});
