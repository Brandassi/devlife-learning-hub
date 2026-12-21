import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
    key: (index) => [...storage.keys()][index] ?? null,
    get length() { return storage.size; },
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
const glossary = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
const drillCards = await vite.ssrLoadModule("/src/services/drillCardsService.ts");
const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
const drillViewSource = await readFile(new URL("../src/pages/DrillCards/DrillCardsView.tsx", import.meta.url), "utf8");
const tooltipSource = await readFile(new URL("../src/components/glossary/GlossaryTooltip.tsx", import.meta.url), "utf8");
const termModalSource = await readFile(new URL("../src/pages/Glossary/AddTermModal.tsx", import.meta.url), "utf8");
const glossaryViewSource = await readFile(new URL("../src/pages/Glossary/GlossaryView.tsx", import.meta.url), "utf8");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const termInput = (term, overrides = {}) => ({
  term,
  category: "Resiliência",
  simpleDefinition: "Definição simples.",
  everydayAnalogy: "Analogia do dia a dia.",
  technicalContext: "Contexto técnico.",
  ...overrides,
});

test("glossary validates fields, rejects accent/case duplicates, and filters accent-insensitively with category", () => {
  assert.throws(() => glossary.addCustomTerm(termInput("   ")), /Informe o termo/);
  assert.throws(() => glossary.addCustomTerm(termInput("Novo", { category: " " })), /categoria/);

  const created = glossary.addCustomTerm(termInput("Polimorfismo"));
  assert.equal(created.category, "Resiliência");
  assert.throws(() => glossary.addCustomTerm(termInput("polimorfísmo")), /Já existe um conceito/);
  assert.equal(glossary.filterGlossaryTerms("POLIMORFÍSMO", "Resiliência").some((item) => item.id === created.id), true);
  assert.equal(glossary.filterGlossaryTerms("polimorfismo", "Outra categoria").some((item) => item.id === created.id), false);
});

test("only authored glossary terms can be changed or removed", () => {
  const authored = glossary.addCustomTerm(termInput("Meu conceito"));
  const updated = glossary.updateCustomTerm(authored.id, termInput("Meu conceito atualizado", { category: "Java" }));

  assert.equal(updated.term, "Meu conceito atualizado");
  assert.throws(() => glossary.updateCustomTerm("timeout", termInput("Tentativa")), /Somente conceitos autorais/);
  assert.equal(glossary.deleteCustomTerm("timeout"), false);
  assert.equal(glossary.deleteCustomTerm(authored.id), true);
  assert.equal(glossary.getAllTerms().some((item) => item.id === authored.id), false);
  assert.match(glossaryViewSource, /item\.isCustom \? \([\s\S]*?Editar conceito/);
  assert.match(glossaryViewSource, /Excluir o conceito autoral[\s\S]*?Confirmar exclusão/);
});

test("duplicate-term feedback leaves the edit dialog and entered values intact", () => {
  assert.match(termModalSource, /catch \(error\)[\s\S]*?setErrors\(\{ form:/);
  assert.match(termModalSource, /onCreated\(termToEdit \? updateCustomTerm[\s\S]*?addCustomTerm\(input\)\)/);
  assert.match(termModalSource, /Já existe um conceito com esse nome/);
});

test("flashcards persist and restore the selected card, category, pending filter, and mastery independently", () => {
  const cards = drillCards.getAllCards();
  assert.ok(cards.length > 1);
  const card = cards[1];

  assert.equal(drillCards.saveDrillCardsProgress({ cardId: card.id, category: card.category, pendingOnly: true }), true);
  assert.deepEqual(drillCards.getDrillCardsProgress(), { cardId: card.id, category: card.category, pendingOnly: true });
  assert.equal(drillCards.saveDrillCardsProgress({ cardId: "unknown", category: "all", pendingOnly: false }), false);
  assert.equal(drillCards.saveCardMastery(card.id, true), true);
  assert.equal(drillCards.getMasteredCardIds().has(card.id), true);
  assert.deepEqual(JSON.parse(storage.get("devlife.drill_cards_progress.v1")), {
    cardId: card.id,
    category: card.category,
    pendingOnly: true,
  });
  assert.equal(storage.has("devlife.drill_cards_mastery.v1"), true);
});

test("flashcard progress and mastery are stashed and restored per local account", () => {
  const firstUser = { id: "learner-a", role: "STUDENT", createdBy: "manager" };
  const secondUser = { id: "learner-b", role: "STUDENT", createdBy: "manager" };
  const card = drillCards.getAllCards()[0];

  ownership.bindLocalDataToUser(firstUser, window.localStorage);
  drillCards.saveDrillCardsProgress({ cardId: card.id, category: card.category, pendingOnly: false });
  drillCards.saveCardMastery(card.id, true);
  ownership.bindLocalDataToUser(secondUser, window.localStorage);
  assert.equal(drillCards.getDrillCardsProgress(), null);
  assert.equal(drillCards.getMasteredCardIds().has(card.id), false);

  ownership.bindLocalDataToUser(firstUser, window.localStorage);
  assert.equal(drillCards.getDrillCardsProgress()?.cardId, card.id);
  assert.equal(drillCards.getMasteredCardIds().has(card.id), true);
});

test("flashcard view supports undo and pending-only mode while ignoring keyboard shortcuts in editing controls", () => {
  assert.match(drillViewSource, /aria-live="polite"[\s\S]*?Desfazer/);
  assert.match(drillViewSource, /aria-pressed=\{pendingOnly\}[\s\S]*?Revisar só pendentes/);
  assert.match(drillViewSource, /Revisar todas as fichas/);
  assert.match(drillViewSource, /input, textarea, select, button, \[contenteditable='true'\]/);
  assert.match(drillViewSource, /document\.activeElement[\s\S]*?closest\(interactive\)/);
});

test("glossary tooltip has keyboard focus support, touch/click toggle, Escape close, and an accessible description", () => {
  assert.match(tooltipSource, /aria-describedby=\{open \? id : undefined\}/);
  assert.match(tooltipSource, /onClick=\{\(\) => \(open \? close\(false\) : setOpen\(true\)\)\}/);
  assert.match(tooltipSource, /event\.key === "Escape"[\s\S]*?close\(true\)/);
  assert.match(tooltipSource, /onFocus/);
});
