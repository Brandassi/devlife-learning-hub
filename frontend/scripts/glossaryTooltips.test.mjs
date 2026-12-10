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

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const glossary = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
const matcher = await vite.ssrLoadModule("/src/components/glossary/glossaryMatcher.ts");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const marked = (text, terms = glossary.getAllTerms()) =>
  matcher.splitByGlossaryTerms(text, terms).filter((segment) => segment.kind === "term");

const customTerm = (term, overrides = {}) => glossary.addCustomTerm({
  term,
  category: "Resiliência",
  simpleDefinition: "Definição simples.",
  everydayAnalogy: "Analogia do dia a dia.",
  technicalContext: "Contexto técnico.",
  ...overrides,
});

test("built-in and authored terms are found in real sentences, keeping the original casing", () => {
  const bulkhead = customTerm("Bulkhead");
  const found = marked("O gateway repassa ao upstream e o bulkhead isola o pool de threads; o TIMEOUT estourou.");

  assert.deepEqual(
    found.map((segment) => segment.term.id),
    ["gateway", "upstream", bulkhead.id, "timeout"],
  );
  assert.deepEqual(found.map((segment) => segment.text), ["gateway", "upstream", "bulkhead", "TIMEOUT"]);
  assert.equal(found[2].term.isCustom, true);

  const text = "Reveja o Pull Request antes do Deploy.";
  const rebuilt = matcher.splitByGlossaryTerms(text, glossary.getAllTerms()).map((segment) => segment.text).join("");
  assert.equal(rebuilt, text);
});

test("compound terms win over their shorter substrings", () => {
  const terms = [
    { id: "api", term: "API", category: "x", simpleDefinition: "a", everydayAnalogy: "b", technicalContext: "c" },
    { id: "api-gateway", term: "API Gateway", category: "x", simpleDefinition: "a", everydayAnalogy: "b", technicalContext: "c" },
  ];
  const found = matcher.splitByGlossaryTerms("O API Gateway protege a API.", terms).filter((segment) => segment.kind === "term");

  assert.deepEqual(found.map((segment) => segment.term.id), ["api-gateway", "api"]);
  assert.equal(found[0].text, "API Gateway");

  const builtIn = marked("Abra o Circuit Breaker quando o Retry falhar.");
  assert.deepEqual(builtIn.map((segment) => segment.text), ["Circuit Breaker", "Retry"]);
});

test("words that only contain a term are not marked, accents included", () => {
  const terms = [
    { id: "api", term: "API", category: "x", simpleDefinition: "a", everydayAnalogy: "b", technicalContext: "c" },
    { id: "idem", term: "Idempotência", category: "x", simpleDefinition: "a", everydayAnalogy: "b", technicalContext: "c" },
  ];

  for (const text of ["rapidapi e apis", "pré-api2 e api_key", "NãoIdempotência", "idempotências"]) {
    assert.deepEqual(matcher.splitByGlossaryTerms(text, terms).filter((segment) => segment.kind === "term"), [], text);
  }

  assert.equal(matcher.splitByGlossaryTerms("A Idempotência importa. (API)", terms).filter((segment) => segment.kind === "term").length, 2);
  assert.equal(marked("O cache e o log do endpoints").length, 2);
});

test("only the first occurrence of a term in a block is marked, and blocks can share the limit", () => {
  const text = "Timeout aqui, timeout ali e TIMEOUT acolá.";
  const segments = matcher.splitByGlossaryTerms(text, glossary.getAllTerms());

  assert.equal(segments.filter((segment) => segment.kind === "term").length, 1);
  assert.equal(segments[0].text, "Timeout");
  assert.equal(segments.map((segment) => segment.text).join(""), text);

  const seen = new Set();
  assert.equal(matcher.splitByGlossaryTerms("Um timeout.", glossary.getAllTerms(), seen).filter((s) => s.kind === "term").length, 1);
  assert.equal(matcher.splitByGlossaryTerms("Outro timeout.", glossary.getAllTerms(), seen).filter((s) => s.kind === "term").length, 0);
});

test("special characters in term names are matched literally and empty input is safe", () => {
  assert.equal(marked("Reunião 1:1 com o time.").length, 1);
  assert.equal(marked("Roda no Pipeline CI/CD do time.")[0].text, "Pipeline CI/CD");
  assert.equal(marked("Use kebab-case nos nomes.")[0].text, "kebab-case");
  assert.deepEqual(matcher.splitByGlossaryTerms("", glossary.getAllTerms()), []);
  assert.deepEqual(matcher.splitByGlossaryTerms("texto livre", []), [{ kind: "text", text: "texto livre" }]);
});

test("the built-in term wins over an authored term with the same name", () => {
  storage.set("devlife.glossary.custom_terms.v1", JSON.stringify([{
    id: "custom-1", term: "Timeout", category: "x", simpleDefinition: "a", everydayAnalogy: "b", technicalContext: "c",
  }]));

  assert.equal(marked("Deu timeout.")[0].term.id, "timeout");
});
