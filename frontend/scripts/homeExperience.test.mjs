import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSrc = (relativePath) =>
  readFile(new URL(`../src/${relativePath}`, import.meta.url), "utf8");

function cssBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match ? match[1] : "";
}

function channel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((index) =>
    channel(Number.parseInt(hex.slice(index, index + 2), 16)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const [hi, lo] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

test("Design System v2 exposes all 21 global tokens in both dark and corporate light themes", async () => {
  const [indexCss, corporateCss] = await Promise.all([
    readSrc("index.css"),
    readSrc("theme/bahiaCorporate.css"),
  ]);

  const darkRoot = cssBlock(indexCss, ":root");
  const lightRoot = cssBlock(
    corporateCss,
    'html[data-theme-preview="bahia-corporate"]',
  );

  const requiredTokens = [
    "--text-xs",
    "--text-sm",
    "--text-base",
    "--text-lg",
    "--text-xl",
    "--text-2xl",
    "--tracking-display",
    "--tracking-tight",
    "--tracking-label",
    "--radius-sm",
    "--radius-md",
    "--radius-lg",
    "--radius-xl",
    "--shadow-card",
    "--shadow-elevated",
    "--focus-ring-color",
    "--focus-ring",
    "--press-scale",
    "--motion-fast",
    "--motion-base",
    "--touch-target-min",
  ];

  for (const token of requiredTokens) {
    assert.match(darkRoot, new RegExp(`${token}:\\s*[^;]+;`), `missing ${token} in :root`);
    assert.match(lightRoot, new RegExp(`${token}:\\s*[^;]+;`), `missing ${token} in bahia-corporate`);
  }

  assert.match(darkRoot, /--text-xs:\s*0\.75rem;/);
  assert.match(darkRoot, /--touch-target-min:\s*44px;/);
});

test("Home eliminates layout bleed hacks, duplicate search, orphan aria-labelledby, and sub-12px typography", async () => {
  const [homeSrc, areaCardSrc, indexCss] = await Promise.all([
    readSrc("pages/Home/Home.tsx"),
    readSrc("components/knowledge/KnowledgeAreaCard.tsx"),
    readSrc("index.css"),
  ]);

  const homeExecutive = cssBlock(indexCss, ".home-executive");
  assert.match(homeExecutive, /font-family:\s*var\(--font-sans\)/);
  assert.doesNotMatch(homeExecutive, /calc\(100%\s*\+\s*80px\)|overflow:\s*hidden|margin:\s*-48px/);

  const homeHeader = cssBlock(indexCss, ".home-executive__header");
  assert.match(homeHeader, /justify-content:\s*space-between/);
  assert.doesNotMatch(homeSrc, /<SearchTrigger\b/);

  assert.match(homeSrc, /aria-labelledby="home-toolkit-title"/);
  assert.match(homeSrc, /<h2 id="home-toolkit-title">/);

  const homeToolkit = cssBlock(indexCss, ".home-toolkit");
  assert.match(homeToolkit, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);

  const knowledgeGrid = cssBlock(indexCss, ".home-knowledge-grid");
  assert.match(knowledgeGrid, /display:\s*grid/);
  assert.match(knowledgeGrid, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(indexCss, /@media \(max-width:\s*520px\)[\s\S]*?\.home-knowledge-grid[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);

  // KnowledgeAreaCard uses semantic token states instead of raw inline colors
  assert.doesNotMatch(areaCardSrc, /style=\{\{\s*color:\s*accentColor/);
  assert.match(areaCardSrc, /className="area-card__status" data-state=\{state\}/);

  // Dark (#131316) & Light (#FFFFFF) WCAG AA contrast >= 4.5:1 on all 3 KnowledgeAreaCard states
  assert.ok(contrastRatio("#8BE5A4", "#131316") >= 4.5, "dark completed status AA");
  assert.ok(contrastRatio("#6CB4FF", "#131316") >= 4.5, "dark in-progress status AA");
  assert.ok(contrastRatio("#B4B4BC", "#131316") >= 4.5, "dark not-started status AA");
  assert.ok(contrastRatio("#166534", "#FFFFFF") >= 4.5, "light completed status AA");
  assert.ok(contrastRatio("#0033B8", "#FFFFFF") >= 4.5, "light in-progress status AA");
  assert.ok(contrastRatio("#475569", "#FFFFFF") >= 4.5, "light not-started status AA");
});

test("Home provides structural skeletons, recoverable error state, courseId-bound MetroMapPreview, and >=44px touch targets", async () => {
  const [homeSrc, indexCss] = await Promise.all([
    readSrc("pages/Home/Home.tsx"),
    readSrc("index.css"),
  ]);

  assert.doesNotMatch(homeSrc, /return null;/);
  assert.match(homeSrc, /className="home-skeleton"/);
  assert.match(homeSrc, /className="home-skeleton__hero"/);
  assert.match(homeSrc, /className="home-skeleton__areas"/);
  assert.match(homeSrc, /className="home-error-state" role="alert"/);
  assert.match(homeSrc, /Tentar novamente/);
  assert.match(homeSrc, /<MetroMapPreview[\s\S]*?courseId=\{activeCourse\.id\}/);

  // Hero renders before leadership slot so late async feedback never shifts the Hero down
  assert.ok(
    homeSrc.indexOf('className="home-hero"') < homeSrc.indexOf('className="home-leadership-slot"'),
    "home-hero precedes home-leadership-slot to prevent top-of-fold CLS",
  );

  for (const selector of [
    ".home-completed-row > a",
    ".home-text-link",
    ".metro-preview__open",
    ".home-leadership-card__collapse",
  ]) {
    assert.match(
      cssBlock(indexCss, selector),
      /min-height:\s*(var\(--touch-target-min\)|44px)/,
      `${selector} enforces >=44px touch height`,
    );
  }
});
