import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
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

const platformSession = await vite.ssrLoadModule("/src/platform/identity/session.ts");
platformSession.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});
const journeyEngine = await vite.ssrLoadModule("/src/services/journeyEngine.ts");
const generated = await vite.ssrLoadModule("/src/services/generatedData.ts");
const knowledge = await vite.ssrLoadModule("/src/services/knowledgeService.ts");
const { DEFAULT_COURSE_ID } = await vite.ssrLoadModule("/src/services/courseIdentity.ts");
const routes = await vite.ssrLoadModule("/src/routes.ts");

test.after(() => vite.close());

test("the Journey filters independently by module and each lesson status", () => {
  const concepts = [
    { id: "a", areaId: "fundamentals", status: "NOT_STARTED" },
    { id: "b", areaId: "fundamentals", status: "IN_PROGRESS" },
    { id: "c", areaId: "collections", status: "COMPLETED" },
    { id: "d", areaId: "collections", status: "NOT_STARTED" },
  ];

  assert.deepEqual(
    journeyEngine
      .filterJourneyConcepts(concepts, "fundamentals", "ALL")
      .map(({ id }) => id),
    ["a", "b"],
  );
  assert.deepEqual(
    journeyEngine
      .filterJourneyConcepts(concepts, null, "NOT_STARTED")
      .map(({ id }) => id),
    ["a", "d"],
  );
  assert.deepEqual(
    journeyEngine
      .filterJourneyConcepts(concepts, "collections", "COMPLETED")
      .map(({ id }) => id),
    ["c"],
  );
  assert.deepEqual(
    journeyEngine
      .filterJourneyConcepts(concepts, "fundamentals", "IN_PROGRESS")
      .map(({ id }) => id),
    ["b"],
  );
});

test("Journey controls are accessible, collapsible, progressive, and URL-backed", async () => {
  const journeyPage = await readFile(
    new URL("../src/pages/Journey/Journey.tsx", import.meta.url),
    "utf8",
  );

  assert.match(journeyPage, /useSearchParams\(\)/);
  assert.match(journeyPage, /aria-label="Filtrar por módulo"/);
  assert.match(journeyPage, /aria-label="Filtrar por status"/);
  assert.match(journeyPage, /Não iniciadas/);
  assert.match(journeyPage, /Em andamento/);
  assert.match(journeyPage, /Concluídas/);
  assert.match(journeyPage, /searchParams\.get\("module"\)/);
  assert.match(journeyPage, /searchParams\.get\("status"\)/);
  assert.match(journeyPage, /nextParams\.set\("open"/);
  assert.match(journeyPage, /nextParams\.set\("focus"/);
  assert.match(journeyPage, /setSearchParams\(nextParams\)/);
  assert.match(journeyPage, /aria-expanded={isOpen}/);
  assert.match(journeyPage, /hidden={!isOpen}/);
  assert.match(journeyPage, /INITIAL_LESSON_LIMIT = 12/);
  assert.match(journeyPage, /Mostrar mais/);
  assert.match(journeyPage, /Nenhuma aula corresponde aos filtros selecionados/);
  assert.match(journeyPage, /activeLesson\?\.areaId/);
  assert.match(journeyPage, /nextLesson\?\.areaId/);
});

test("Knowledge is a thematic index, while Journey explicitly guides the next action", async () => {
  const [journeyPage, knowledgePage, areaPage] = await Promise.all([
    readFile(new URL("../src/pages/Journey/Journey.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Knowledge/Knowledge.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/KnowledgeArea/KnowledgeArea.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(journeyPage, /Jornada de aprendizagem/);
  assert.match(journeyPage, /Saiba o que fazer agora/);
  assert.match(knowledgePage, /Consulte conceitos por tema e área de conhecimento/);
  assert.match(knowledgePage, /use a Jornada/);
  assert.match(areaPage, /Consulta por tema/);
});

test("the bare concept and knowledge-area routes lead to useful indexes", async () => {
  const [app, conceptIndex] = await Promise.all([
    readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Concept/ConceptIndex.tsx", import.meta.url), "utf8"),
  ]);

  assert.equal(routes.routePatterns.conceptIndex, "/concept");
  assert.equal(routes.routePatterns.knowledgeAreaIndex, "/knowledge-area");
  assert.match(app, /path={routePatterns\.conceptIndex}[\s\S]*?element={<ConceptIndex \/>}/);
  assert.match(app, /path={routePatterns\.knowledgeAreaIndex}[\s\S]*?Navigate to={paths\.knowledge} replace/);
  assert.match(conceptIndex, /decision\.redirectHref/);
  assert.match(conceptIndex, /useResumeShortcut/);
});

test("previous, next, prerequisite, and knowledge-area links resolve to existing routes", async () => {
  const conceptIds = new Set(generated.concepts.map(({ id }) => id));
  const areas = await knowledge.getKnowledgeAreas(DEFAULT_COURSE_ID);
  const areaIds = new Set(areas.map(({ id }) => id));
  const [learningPath, conceptPath] = await Promise.all([
    readFile(new URL("../src/components/knowledge/LearningPath.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/knowledge/ConceptPathSection.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(learningPath, /paths\.concept\(concept\.id\)/);
  assert.match(conceptPath, /paths\.concept\(concept\.id\)/);

  const details = await Promise.all(
    generated.concepts.map(({ id }) =>
      knowledge.getConceptDetail(id, DEFAULT_COURSE_ID),
    ),
  );

  for (const detail of details) {
    assert.ok(detail);
    assert.ok(conceptIds.has(detail.id));
    assert.match(routes.paths.concept(detail.id), /^\/concept\/[^/?#]+$/);
    assert.ok(areaIds.has(detail.area.id));
    assert.match(routes.paths.knowledgeArea(detail.area.id), /^\/knowledge-area\/[^/?#]+$/);

    for (const linked of [
      detail.sequence.previous,
      detail.sequence.next,
      ...detail.relations.before,
      ...detail.relations.after,
      ...detail.relations.related,
    ]) {
      if (linked !== null) {
        assert.ok(conceptIds.has(linked.id), `${detail.id} references valid concept ${linked.id}`);
        assert.match(routes.paths.concept(linked.id), /^\/concept\/[^/?#]+$/);
      }
    }
  }
});
