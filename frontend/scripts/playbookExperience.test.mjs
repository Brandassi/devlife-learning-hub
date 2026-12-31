import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map([["devlife.owner.v1", "local"]]);
const localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
  key: (index) => [...storage.keys()][index] ?? null,
  get length() {
    return storage.size;
  },
};

globalThis.window = {
  localStorage,
  sessionStorage: localStorage,
  location: { origin: "http://localhost:5173" },
  addEventListener() {},
  dispatchEvent() {
    return true;
  },
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval() {},
};
globalThis.document = {
  addEventListener() {},
  visibilityState: "visible",
};

const root = new URL("..", import.meta.url).pathname;
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const playbook = await vite.ssrLoadModule("/src/services/architecturePlaybookService.ts");
test.after(() => vite.close());

const page = readFileSync(new URL("../src/pages/Playbook/PlaybookView.tsx", import.meta.url), "utf8");
const drillCards = readFileSync(new URL("../src/pages/DrillCards/DrillCardsView.tsx", import.meta.url), "utf8");
const consoleComponent = readFileSync(new URL("../src/components/code/JavaPlaygroundConsole.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

test("local playbook search normalizes accents and matches lesson details and code", () => {
  const exceptions = playbook.PLAYBOOK_CHAPTERS.find((chapter) => chapter.moduleId === "exceptions");
  const threads = playbook.PLAYBOOK_CHAPTERS.find((chapter) => chapter.moduleId === "threads");
  const io = playbook.PLAYBOOK_CHAPTERS.find((chapter) => chapter.moduleId === "io");

  assert.ok(exceptions && threads && io);
  assert.equal(playbook.matchesPlaybookChapterQuery(exceptions, "excecoes"), true);
  assert.equal(playbook.matchesPlaybookChapterQuery(threads, "AtomicInteger"), true);
  assert.equal(playbook.matchesPlaybookChapterQuery(io, "Files.newBufferedWriter"), true);
  assert.equal(playbook.matchesPlaybookChapterQuery(io, "termo-que-nao-existe"), false);
  assert.match(page, /setSearchParams\(next, \{ replace \}\)/);
  assert.match(page, /if \(value\) next\.set\("q", value\)/);
});

test("chapters and nested sections have direct links that retain search context", () => {
  assert.match(page, /new URLSearchParams\(searchParams\)/);
  assert.match(page, /if \(moduleId\) next\.set\("modulo", moduleId\)/);
  assert.match(page, /return `\$\{pathname\}\$\{search \? `\?\$\{search\}` : ""\}#\$\{id\}`/);
  assert.match(page, /className="playbook-anchor-copy"/);
  assert.match(page, /navigator\.clipboard\.writeText\(new URL\(href, window\.location\.origin\)\.href\)/);
  assert.match(page, /Copiar link da seção/);
  assert.match(page, /role="status">Link copiado!/);
  assert.match(page, /playbook-trap-\$\{chapter\.moduleId\}-\$\{slug\(trap\.trapTitle\)\}/);
  assert.match(page, /playbook-section-\$\{chapter\.moduleId\}-snippet/);
  assert.match(page, /collapsedDetails\.open = true/);
});

test("each chapter exposes Objective, Example, Command, and Expected result blocks", () => {
  for (const label of ["Objetivo", "Exemplo", "Comando", "Resultado esperado"]) {
    assert.match(page, new RegExp(`<h4>${label}</h4>`));
  }
  assert.match(page, /chapter\.subtitle/);
  assert.match(page, /firstTrap\?\.goodExample/);
  assert.match(page, /chapter\.goldenRules\[0\]/);
  assert.match(page, /firstTrap\.whatHappens/);
  assert.match(page, /<AccessibleCodeBlock codeText=\{example\}/);
  assert.match(page, /<AccessibleCodeBlock\s+codeText=\{trap\.badExample\}/);
  assert.match(page, /<AccessibleCodeBlock\s+codeText=\{chapter\.productionSnippet\.code\.trim\(\)\}/);
});

test("the console describes simulation honestly and removes the misleading action label", () => {
  assert.doesNotMatch(drillCards, /Testar Execução no Console/);
  assert.match(drillCards, /Simular saída/);
  assert.match(consoleComponent, /Saída simulada didática: não executa um ambiente real nem altera sistemas/);
  assert.match(consoleComponent, /aria-label="Simular saída novamente"/);
  assert.match(consoleComponent, /aria-live="polite"/);
  assert.match(consoleComponent, /Simulação didática · não executa ambiente real/);
});

test("playbook links and reading blocks wrap responsively with 44px touch targets", () => {
  assert.match(styles, /\.playbook-anchor-link,\s*\.playbook-anchor-copy\s*\{[\s\S]*?min-height:\s*44px/);
  assert.match(styles, /\.playbook-reading-guide\s*\{[\s\S]*?repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(styles, /@media \(max-width: 520px\) \{[\s\S]*?\.playbook-reading-guide\s*\{[\s\S]*?minmax\(0,\s*1fr\)/);
  assert.match(styles, /\.playbook-reading-guide__item\s*\{[\s\S]*?var\(--surface-field\)/);
  assert.match(styles, /\.playbook-reading-guide__item pre\s*\{[\s\S]*?white-space:\s*pre;/);
  assert.match(styles, /\.playbook-reading-guide__item \.accessible-code-block\[data-wrap="true"\] pre\s*\{[\s\S]*?white-space:\s*pre-wrap;/);
  assert.match(styles, /\.playbook-page \.accessible-code-block__toolbar \.btn\[aria-pressed="true"\]/);
  assert.match(styles, /\.accessible-code-block\[data-wrap="true"\] \.lesson-challenge__code-pre\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(styles, /\.playbook-anchor-link:focus-visible/);
});
