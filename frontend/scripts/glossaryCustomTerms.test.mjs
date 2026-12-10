import assert from "node:assert/strict";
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

const KEY = "devlife.glossary.custom_terms.v1";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const glossary = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const input = (overrides = {}) => ({
  term: "Bulkhead",
  category: "Arquitetura & Nuvem",
  simpleDefinition: "Isola partes do sistema para uma falha não afundar tudo.",
  everydayAnalogy: "Como a antepara de um navio, que contém a água num único compartimento.",
  technicalContext: "Aparece em pools de threads separados por serviço.",
  ...overrides,
});

test("a new authored term is trimmed, gets a custom id and persists in localStorage", () => {
  const created = glossary.addCustomTerm(input({ term: "  Bulkhead  ", codeSnippet: "  breaker.open();  " }));

  assert.match(created.id, /^custom-\d+/);
  assert.equal(created.term, "Bulkhead");
  assert.equal(created.codeSnippet, "breaker.open();");
  assert.equal(created.isCustom, true);
  assert.ok(Date.parse(created.createdAt) > 0);

  const stored = JSON.parse(storage.get(KEY));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].id, created.id);
  assert.deepEqual(glossary.getCustomTerms().map((item) => item.id), [created.id]);

  const second = glossary.addCustomTerm(input({ term: "Dead Letter Queue" }));
  assert.notEqual(second.id, created.id);
  assert.equal(glossary.addCustomTerm(input({ term: "Outro" })).codeSnippet, undefined);
});

test("getAllTerms joins the 40 built-in terms with the authored ones, without repeated ids", () => {
  assert.equal(glossary.getAllGlossaryTerms().length, 40);
  assert.equal(glossary.getAllTerms().length, 40);

  const created = glossary.addCustomTerm(input());
  const all = glossary.getAllTerms();

  assert.equal(all.length, 41);
  assert.equal(new Set(all.map((item) => item.id)).size, 41);
  assert.equal(all.at(-1).id, created.id);
  assert.ok(glossary.getGlossaryCategories().includes("Arquitetura & Nuvem"));
  assert.equal(glossary.filterGlossaryTerms("antepara", null)[0].id, created.id);

  const clashing = { ...created, term: "Clash", id: glossary.getAllGlossaryTerms()[0].id };
  storage.set(KEY, JSON.stringify([clashing]));
  assert.equal(glossary.getAllTerms().length, 40);
});

test("an authored term may open a new category", () => {
  glossary.addCustomTerm(input({ category: "Resiliência" }));
  assert.ok(glossary.getGlossaryCategories().includes("Resiliência"));
});

test("empty and duplicate terms are rejected and nothing is stored", () => {
  for (const field of ["term", "category", "simpleDefinition", "everydayAnalogy", "technicalContext"]) {
    assert.throws(() => glossary.addCustomTerm(input({ [field]: "   " })), Error, field);
  }

  assert.throws(() => glossary.addCustomTerm(input({ term: "endpoint" })), /Já existe/);
  assert.equal(glossary.isTermDuplicate("ENDPOINT"), true);
  assert.equal(glossary.isTermDuplicate("  endpoint "), true);
  assert.equal(glossary.isTermDuplicate("Termo inédito"), false);
  assert.equal(glossary.isTermDuplicate("   "), false);

  glossary.addCustomTerm(input());
  assert.throws(() => glossary.addCustomTerm(input({ term: "bulkhead" })), /Já existe/);
  assert.equal(glossary.getCustomTerms().length, 1);
});

test("deleteCustomTerm removes only the authored term and never a built-in one", () => {
  const kept = glossary.addCustomTerm(input({ term: "Mantido" }));
  const removed = glossary.addCustomTerm(input({ term: "Removido" }));

  assert.equal(glossary.deleteCustomTerm(removed.id), true);
  assert.deepEqual(glossary.getCustomTerms().map((item) => item.id), [kept.id]);
  assert.equal(glossary.deleteCustomTerm(removed.id), false);

  const builtIn = glossary.getAllGlossaryTerms()[0].id;
  assert.equal(glossary.deleteCustomTerm(builtIn), false);
  assert.equal(glossary.getAllGlossaryTerms().length, 40);
  assert.equal(glossary.getAllTerms().length, 41);
});

test("corrupted storage falls back to the built-in catalog", () => {
  storage.set(KEY, "not json");
  assert.deepEqual(glossary.getCustomTerms(), []);
  storage.set(KEY, JSON.stringify({ not: "an array" }));
  assert.deepEqual(glossary.getCustomTerms(), []);
  storage.set(KEY, JSON.stringify([{ id: "custom-1" }, null, 3]));
  assert.deepEqual(glossary.getCustomTerms(), []);
  assert.equal(glossary.getAllTerms().length, 40);
});
