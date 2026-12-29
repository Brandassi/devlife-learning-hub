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

test("DrillCards stacks faces in a fluid CSS Grid without fixed-height clipping or nested scroll", async () => {
  const indexCss = await readSrc("index.css");

  const flipper = cssBlock(indexCss, ".drill-card-flipper");
  const face = cssBlock(indexCss, ".drill-card-face");
  const back = cssBlock(indexCss, ".drill-card-back");

  assert.match(flipper, /display:\s*grid/);
  assert.match(flipper, /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(flipper, /min-height:\s*380px/);

  assert.match(face, /grid-area:\s*1\s*\/\s*1/);
  assert.match(face, /position:\s*relative/);
  assert.doesNotMatch(face, /position:\s*absolute|height:\s*100%/);
  assert.doesNotMatch(back, /overflow-y:\s*auto/);
});

test("DrillCards prevents accidental back-face flips and transfers focus atomically before inert", async () => {
  const view = await readSrc("pages/DrillCards/DrillCardsView.tsx");

  // Container itself has no generic onClick; only front face & dedicated buttons flip
  const flipperTag = view.match(/<div\s+className=\{`drill-card-flipper[\s\S]*?>/)?.[0] ?? "";
  assert.ok(flipperTag.length > 0, "found .drill-card-flipper tag");
  assert.doesNotMatch(flipperTag, /onClick=/);

  assert.match(view, /className="drill-card-face drill-card-front"[\s\S]*?onClick=\{\(\)\s*=>\s*setCardFlipped\(true\)\}/);
  const backTag = view.match(/<section\s+className="drill-card-face drill-card-back"[\s\S]*?>/)?.[0] ?? "";
  assert.doesNotMatch(backTag, /onClick=/);

  assert.match(view, /className="drill-cards-button drill-card-unflip"[\s\S]*?onClick=\{\(\)\s*=>\s*setCardFlipped\(false\)\}/);
  assert.match(view, /document\.activeElement\.blur\(\)[\s\S]*?flushSync\(\(\)\s*=>\s*\{\s*setFlipped\(nextFlipped\);\s*\}\)[\s\S]*?targetHeading\?\.focus/);
});

test("DrillCards global keyboard shortcuts ignore editable inputs without blocking buttons, and keep h1->h2->h3 intact", async () => {
  const [view, consoleView] = await Promise.all([
    readSrc("pages/DrillCards/DrillCardsView.tsx"),
    readSrc("components/code/JavaPlaygroundConsole.tsx"),
  ]);

  assert.match(view, /const EDITABLE_CONTROLS = "input, textarea, select, \[contenteditable='true'\]"/);
  const globalKeyEffect = view.slice(
    view.indexOf("const onKeyDown = (event: globalThis.KeyboardEvent)"),
    view.indexOf("window.addEventListener(\"keydown\", onKeyDown)"),
  );
  assert.match(globalKeyEffect, /closest\(EDITABLE_CONTROLS\)/);
  assert.match(globalKeyEffect, /event\.key === "ArrowLeft"/);
  assert.match(globalKeyEffect, /event\.key === "ArrowRight"/);
  assert.match(globalKeyEffect, /event\.key === "m" \|\| event\.key === "M"/);
  assert.doesNotMatch(
    globalKeyEffect.slice(0, globalKeyEffect.indexOf('if (event.key === " ")')),
    /button/,
  );

  // h1 on page -> h2 on both front and back faces -> h3 in JavaPlaygroundConsole
  assert.match(view, /<h1 className="page-title">Fichas de Treino Java<\/h1>/);
  assert.match(view, /<h2 ref=\{frontHeadingRef\} tabIndex=\{-1\} className="drill-card-question">/);
  assert.match(view, /<h2 ref=\{backHeadingRef\} tabIndex=\{-1\} className="drill-card-answer">/);
  assert.match(consoleView, /<h3 className="java-console__title">/);
});

test("DrillCards includes session progress bar, Focus/Grid mode toggle, quick search, and per-category counters", async () => {
  const [view, indexCss] = await Promise.all([
    readSrc("pages/DrillCards/DrillCardsView.tsx"),
    readSrc("index.css"),
  ]);

  assert.match(view, /className="drill-session-bar"/);
  assert.match(view, /role="progressbar"[\s\S]*?aria-valuenow=\{safeIndex \+ 1\}/);
  assert.match(view, /Modo Foco/);
  assert.match(view, /Visão Geral \(\{deck\.length\}\)/);
  assert.match(view, /className="drill-overview-grid"/);
  assert.match(view, /id="drill-cards-search-input"/);
  assert.match(view, /className="drill-cards-chip__count"[\s\S]*?\{counts\.mastered\}\/\{counts\.total\}/);

  assert.match(cssBlock(indexCss, ".drill-cards-button,\n.drill-cards-chip"), /min-height:\s*var\(--touch-target-min\)/);
  assert.match(indexCss, /\.drill-cards-button:active:not\(:disabled\)[\s\S]*?transform:\s*scale\(var\(--press-scale\)\)/);
});
