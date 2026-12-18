import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  addEventListener() {},
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
};
globalThis.document = {
  addEventListener() {},
  visibilityState: "visible",
};

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const model = await vite.ssrLoadModule("/src/components/navigation/commandPaletteModel.ts");
const glossary = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
const { searchKnowledge } = await vite.ssrLoadModule("/src/services/searchService.ts");
const navigation = await vite.ssrLoadModule("/src/platform/experience/navigation.ts");
const platformSession = await vite.ssrLoadModule("/src/platform/identity/session.ts");
platformSession.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const session = (role) => ({
  role,
  authentication: "session",
  permissions: new Set([
    "learning:use", "leadership:view", "platform:view",
    "user:manage", "analytics:view-all",
  ]),
});

function items(corporate = true, role = "STUDENT") {
  const entries = navigation.navigationFor(role, session(role)).flatMap((group) => group.items);

  return [
    ...model.buildNavigationItems(entries),
    ...model.buildGlossaryItems(glossary.getAllTerms(), "/glossary"),
    ...model.buildActionItems(corporate),
  ];
}

const labels = (sections, group) => sections.find((section) => section.group === group)?.items.map((item) => item.label) ?? [];

test("partial text finds pages and glossary terms, ignoring case and accents", () => {
  assert.ok(labels(model.filterPaletteItems(items(), "play"), "navigation").includes("Playbook Técnico"));
  assert.ok(labels(model.filterPaletteItems(items(), "circ"), "glossary").includes("Circuit Breaker"));
  assert.ok(labels(model.filterPaletteItems(items(), "CIRC"), "glossary").includes("Circuit Breaker"));
  assert.ok(labels(model.filterPaletteItems(items(), "glossario"), "navigation").includes("Glossário do Aprendiz"));
  assert.ok(labels(model.filterPaletteItems(items(), "idempotencia"), "glossary").includes("Idempotência"));
  assert.ok(labels(model.filterPaletteItems(items(), "fichas"), "navigation").includes("Fichas de Treino"));
  assert.ok(labels(model.filterPaletteItems(items(), "diario"), "navigation").includes("Diário de Bordo"));
  assert.ok(labels(model.filterPaletteItems(items(), "war"), "navigation").includes("Simulador de Incidentes"), "alias of the War Room");
  assert.ok(labels(model.filterPaletteItems(items(), "incidentes"), "navigation").includes("Simulador de Incidentes"));
  assert.deepEqual(model.filterPaletteItems(items(), "zzzxyz"), []);
});

test("the knowledge search finds Garbage Collector by English and Portuguese synonyms", async () => {
  const english = await searchKnowledge("garbage collector");
  const acronym = await searchKnowledge("GC");
  const portuguese = await searchKnowledge("coletor de lixo");
  const garbageCollector = (response) =>
    response.groups.flatMap((group) => group.results).some(
      (result) =>
        result.target.kind === "concept" &&
        result.target.conceptId === "garbage-collector",
    );

  assert.ok(garbageCollector(english), "the existing English title remains searchable");
  assert.ok(garbageCollector(acronym), "the GC acronym reaches the lesson");
  assert.ok(garbageCollector(portuguese), "the translated synonym reaches the lesson");
  const aliasResult = portuguese.groups
    .flatMap((group) => group.results)
    .find((result) => result.target.kind === "concept" && result.target.conceptId === "garbage-collector");
  assert.ok(aliasResult?.excerpt?.some((part) => part.match));

  const globalPaletteResults = model.buildKnowledgeItems(english.groups);
  assert.ok(
    model.flattenSections(
      model.filterPaletteItems(items(), "garbage collector", globalPaletteResults),
    ).some(
      (item) =>
        item.typeLabel === "Aula" &&
        item.target.kind === "route" &&
        item.target.to === "/concept/garbage-collector",
    ),
    "the global palette exposes the matching lesson",
  );
});

test("glossary definitions and technical context are searchable without accents", () => {
  const found = labels(
    model.filterPaletteItems(items(), "guarda objetos criados"),
    "glossary",
  );

  assert.ok(found.includes("Heap Memory"));
  assert.ok(
    labels(model.filterPaletteItems(items(), "memoria"), "glossary").includes("Heap Memory"),
  );
});

test("knowledge results preserve type labels and navigate to the matching lesson section", async () => {
  const practice = model.buildKnowledgeItems(
    (await searchKnowledge("Prática")).groups,
  );
  const practiceResult = practice.find(
    (item) =>
      item.typeLabel === "Seção" &&
      item.target.kind === "route" &&
      item.target.to.endsWith("#pratica"),
  );

  assert.ok(practiceResult, "practice results open the exact practice anchor");
  const lesson = model.buildKnowledgeItems(
    (await searchKnowledge("Garbage Collector")).groups,
  );
  assert.ok(lesson.some((item) => item.typeLabel === "Aula"));

  const studyGuide = model.buildKnowledgeItems(
    (await searchKnowledge("guia de estudo")).groups,
  );
  assert.ok(
    studyGuide.some(
      (item) =>
        item.typeLabel === "Seção" &&
        item.target.kind === "route" &&
        item.target.to.endsWith("#guia-de-estudo"),
    ),
  );
});

test("navigation tools have clear result types and matched text is highlighted", () => {
  const api = model.flattenSections(model.filterPaletteItems(items(), "openapi"));
  const playbook = model.flattenSections(model.filterPaletteItems(items(), "playbook"));

  assert.ok(api.some((item) => item.typeLabel === "OpenAPI"));
  assert.ok(playbook.some((item) => item.typeLabel === "Playbook"));
  assert.deepEqual(model.highlightQuery("Idempotência", "idempotencia"), [
    { text: "Idempotência", match: true },
  ]);
});

test("a prefix beats a contained word, and several words must all match", () => {
  const found = labels(model.filterPaletteItems(items(), "pipe"), "glossary");
  assert.equal(found[0], "Pipeline CI/CD");

  assert.ok(labels(model.filterPaletteItems(items(), "pull req"), "glossary").includes("Pull Request"));
  assert.equal(labels(model.filterPaletteItems(items(), "pull zzz"), "glossary").length, 0);
});

test("results come grouped in order: Navegação, Glossário, Conteúdo, Ações", () => {
  const content = [{ id: "content:x", group: "content", label: "Aula de reflexão", target: { kind: "route", to: "/concept/reflection" } }];
  const sections = model.filterPaletteItems(items(), "tema", content);

  assert.deepEqual(sections.map((section) => section.group), ["glossary", "content", "actions"]);
  assert.deepEqual(model.GROUP_ORDER, ["navigation", "glossary", "content", "actions"]);

  const mixed = model.filterPaletteItems(items(), "t", content);
  const order = mixed.map((section) => section.group);
  assert.deepEqual(order, [...order].sort((a, b) => model.GROUP_ORDER.indexOf(a) - model.GROUP_ORDER.indexOf(b)));
  assert.deepEqual(mixed.map((section) => section.label), order.map((group) => model.GROUP_LABELS[group]));
  assert.deepEqual(Object.values(model.GROUP_LABELS), ["Navegação", "Glossário", "Conteúdo", "Ações"]);
});

test("without a query only pages and actions are listed; the glossary is capped while typing", () => {
  const empty = model.filterPaletteItems(items(), "");
  assert.deepEqual(empty.map((section) => section.group), ["navigation", "actions"]);

  const many = model.filterPaletteItems(items(), "e");
  assert.ok(labels(many, "glossary").length <= 6);
  assert.equal(model.flattenSections(many).length, many.reduce((sum, section) => sum + section.items.length, 0));
});

test("authored glossary terms are searchable and open the glossary filtered by the term", () => {
  glossary.addCustomTerm({
    term: "Bulkhead Ágil",
    category: "Resiliência",
    simpleDefinition: "Isola falhas.",
    everydayAnalogy: "Antepara de navio.",
    technicalContext: "Pools separados.",
  });
  const found = model.flattenSections(model.filterPaletteItems(items(), "bulkhead")).find((item) => item.group === "glossary");

  assert.equal(found.label, "Bulkhead Ágil");
  assert.match(found.hint, /Autoral/);
  assert.deepEqual(found.target, { kind: "route", to: "/glossary?q=Bulkhead%20%C3%81gil" });
});

test("system actions follow the current theme", () => {
  const on = model.buildActionItems(true).map((item) => item.label);
  const off = model.buildActionItems(false).map((item) => item.label);

  assert.ok(on.includes("Alternar Tema (Claro / Escuro)") && on.includes("Desativar tema Bahia Corporate"));
  assert.ok(off.includes("Ver tema Bahia Corporate"));
  assert.ok(labels(model.filterPaletteItems(items(false), "bahia"), "actions").includes("Ver tema Bahia Corporate"));
});

test("navigation only lists the pages the role may open", () => {
  const student = labels(model.filterPaletteItems(items(true, "STUDENT"), ""), "navigation");
  const manager = labels(model.filterPaletteItems(items(true, "MANAGER"), ""), "navigation");
  const admin = labels(model.filterPaletteItems(items(true, "ADMIN"), ""), "navigation");

  assert.ok(student.includes("Fichas de Treino") && !student.includes("Visão de Gestão") && !student.includes("Usuários"));
  assert.deepEqual(manager, ["Visão de Gestão", "Glossário do Aprendiz"]);
  assert.ok(admin.includes("Visão de Gestão") && admin.includes("Usuários"));
});

test("arrow-key selection stops at the first and the last item", () => {
  assert.equal(model.moveSelection(0, 1, 3), 1);
  assert.equal(model.moveSelection(2, 1, 3), 2, "ArrowDown on the last item stays on it");
  assert.equal(model.moveSelection(0, -1, 3), 0, "ArrowUp on the first item stays on it");
  assert.equal(model.moveSelection(1, -1, 3), 0);
  assert.equal(model.moveSelection(5, 1, 3), 2, "a stale index is brought back into range");
  assert.equal(model.moveSelection(0, 1, 0), 0, "an empty list has nothing to select");
  assert.equal(model.moveSelection(0, 1, 1), 0);

  const flat = model.flattenSections(model.filterPaletteItems(items(), "t"));
  let index = 0;
  for (let step = 0; step < flat.length + 10; step += 1) index = model.moveSelection(index, 1, flat.length);
  assert.equal(index, flat.length - 1);
});

test("the palette announces empty searches, highlights typed results, closes on Escape, and opens on mobile", async () => {
  const [palette, sidebar, focusTrap] = await Promise.all([
    readFile(new URL("../src/components/navigation/CommandPalette.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation/Sidebar.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/hooks/useDialogFocus.ts", import.meta.url), "utf8"),
  ]);

  assert.deepEqual(
    model.filterPaletteItems(items(), "zzxyz", model.buildKnowledgeItems((await searchKnowledge("zzxyz")).groups)),
    [],
  );
  assert.match(palette, /Não encontrei resultados para/);
  assert.match(palette, /command-palette-item__type/);
  assert.match(palette, /<mark key=\{index\}>/);
  assert.match(palette, /useDialogFocus\(dialogRef, onClose, true, inputRef\)/);
  assert.match(focusTrap, /if \(event\.key === "Escape"\)[\s\S]*?onClose\(\)/);
  assert.match(sidebar, /aria-label="Abrir paleta de comandos"[\s\S]*?onClick=\{openPalette\}/);
});
