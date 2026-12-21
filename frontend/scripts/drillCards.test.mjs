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
  },
};

const CATEGORIES = ["syntax", "control-flow", "exceptions", "collections", "oop-core"];
const DIFFICULTIES = ["iniciante", "intermediario"];
const catalogUrl = new URL("../src/data/drillCards.json", import.meta.url);

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const service = await vite.ssrLoadModule("/src/services/drillCardsService.ts");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const rawCatalog = JSON.parse(await readFile(catalogUrl, "utf8"));

test("the catalog file exists and holds at least 12 cards", () => {
  assert.ok(Array.isArray(rawCatalog));
  assert.ok(rawCatalog.length >= 12, `only ${rawCatalog.length} cards`);
});

test("every card has the required fields filled in", () => {
  for (const card of rawCatalog) {
    for (const field of ["id", "category", "difficulty", "question", "codeSnippet", "explanation"]) {
      assert.equal(typeof card[field], "string", `${card.id}.${field}`);
      assert.ok(card[field].trim().length > 0, `${card.id}.${field} is empty`);
    }
  }
});

test("ids are unique", () => {
  const ids = rawCatalog.map((card) => card.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("categories and difficulties belong to the allowed unions, and every category is covered", () => {
  for (const card of rawCatalog) {
    assert.ok(CATEGORIES.includes(card.category), `${card.id}: ${card.category}`);
    assert.ok(DIFFICULTIES.includes(card.difficulty), `${card.id}: ${card.difficulty}`);
  }

  for (const category of CATEGORIES) {
    assert.ok(rawCatalog.some((card) => card.category === category), `no card for ${category}`);
  }
});

test("the service exposes the whole validated catalog", () => {
  assert.equal(service.getAllCards().length, rawCatalog.length);
});

test("getCardsByCategory filters without changing the catalog", () => {
  const before = JSON.stringify(service.getAllCards());

  for (const category of CATEGORIES) {
    const cards = service.getCardsByCategory(category);
    assert.ok(cards.length > 0);
    assert.ok(cards.every((card) => card.category === category));
  }

  assert.equal(service.getCardsByCategory("all").length, rawCatalog.length);
  service.getCardsByCategory("syntax").pop();
  service.getAllCards().pop();
  assert.equal(JSON.stringify(service.getAllCards()), before);
});

test("shuffleCards returns a new list with the same cards and leaves the input untouched", () => {
  const original = service.getAllCards();
  const snapshot = original.map((card) => card.id);
  const shuffled = service.shuffleCards(original);

  assert.notEqual(shuffled, original);
  assert.deepEqual(original.map((card) => card.id), snapshot);
  assert.deepEqual(shuffled.map((card) => card.id).sort(), [...snapshot].sort());
  assert.deepEqual(service.shuffleCards([]), []);
});

test("mastery is stored under devlife.drill_cards_mastery.v1 and can be undone", () => {
  const [first, second] = service.getAllCards();
  const firstId = first.id;
  const secondId = second.id;

  assert.equal(service.getMasteredCardIds().size, 0);

  service.saveCardMastery(firstId, true);
  service.saveCardMastery(secondId, true);
  service.saveCardMastery(firstId, true);
  assert.deepEqual([...service.getMasteredCardIds()].sort(), [firstId, secondId].sort());
  assert.ok(storage.has("devlife.drill_cards_mastery.v1"));

  service.saveCardMastery(firstId, false);
  assert.deepEqual([...service.getMasteredCardIds()], [secondId]);

  storage.set("devlife.drill_cards_mastery.v1", "not json");
  assert.equal(service.getMasteredCardIds().size, 0);
});
