import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

function memoryStorage() {
  const values = new Map();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}

const localStorage = memoryStorage();
const sessionStorage = memoryStorage();
globalThis.window = {
  localStorage,
  sessionStorage,
  location: { origin: "http://localhost:5173" },
  addEventListener() {},
  removeEventListener() {},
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

test.after(() => vite.close());

test("the compact exercise index stays in sync and preserves sync record ownership", async () => {
  const exercises = JSON.parse(
    readFileSync(new URL("../src/generated/exercises.json", import.meta.url), "utf8"),
  );
  const index = JSON.parse(
    readFileSync(new URL("../src/generated/exerciseConceptIndex.json", import.meta.url), "utf8"),
  );
  const syncSource = readFileSync(new URL("../src/persistence/syncService.ts", import.meta.url), "utf8");
  const expected = Object.fromEntries(exercises.map(({ id, conceptId }) => [id, conceptId]));

  assert.deepEqual(index, expected);
  assert.doesNotMatch(syncSource, /services\/exerciseService/);
  assert.match(syncSource, /exerciseConceptIndexJson/);

  const sync = await vite.ssrLoadModule("/src/persistence/syncService.ts");
  const result = sync.withConceptIds({
    practice: {
      results: {
        "introducao-1": { correct: true },
        "unknown-exercise": { correct: false },
      },
    },
  });

  assert.equal(result.practice.results["introducao-1"].conceptId, "introducao");
  assert.deepEqual(result.practice.results["unknown-exercise"], { correct: false });
});

test("guided sessions resume after reload and support skip, add, early finish, and discard", async () => {
  const { concepts } = await vite.ssrLoadModule("/src/services/generatedData.ts");
  const firstConcept = concepts[0];
  const secondConcept = concepts[1];
  const thirdConcept = concepts[2];
  assert.ok(firstConcept && secondConcept && thirdConcept);

  const action = (conceptId, id) => ({
    id,
    kind: "lesson",
    tier: "unfinished-concept",
    rank: 5,
    conceptId,
    title: `Aula ${conceptId}`,
    areaTitle: "Fundamentos",
    minutes: 5,
    impact: "medium",
    gain: 1,
    reasons: [],
    focusTopics: [],
    count: 0,
    opens: "concept",
    partial: false,
  });
  const plan = {
    sessions: [{ minutes: 15, actions: [action(firstConcept.id, "lesson:first")] }],
  };
  const original = await vite.ssrLoadModule("/src/services/guidedSessionStore.ts");

  assert.equal(original.startGuidedSession(plan, 15), true);
  const started = original.getGuidedSession();
  assert.ok(started);
  assert.equal(sessionStorage.getItem("devlife.session.v1") !== null, true);

  const reloadedVite = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const resumed = await reloadedVite.ssrLoadModule("/src/services/guidedSessionStore.ts");
    assert.equal(resumed.getGuidedSession()?.id, started.id);
    assert.equal(resumed.getGuidedSession()?.currentIndex, 0);

    resumed.includeInSession(action(secondConcept.id, "lesson:second"));
    resumed.skipCurrentStep();
    assert.equal(resumed.getGuidedSession()?.steps[0]?.status, "skipped");
    assert.equal(resumed.getGuidedSession()?.steps.length, 2);

    resumed.includeInSession(action(thirdConcept.id, "lesson:third"));
    resumed.finishGuidedSession();
    assert.notEqual(resumed.getGuidedSession()?.finishedAt, null);

    resumed.discardGuidedSession();
    assert.equal(resumed.getGuidedSession(), null);
    assert.equal(sessionStorage.getItem("devlife.session.v1"), null);
  } finally {
    await reloadedVite.close();
  }
});

test("secondary pages are split, and empty timelines explain how to begin", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const home = readFileSync(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8");
  const concept = readFileSync(new URL("../src/pages/Concept/Concept.tsx", import.meta.url), "utf8");
  const lessonChallenge = readFileSync(
    new URL("../src/components/knowledge/LessonChallengeCard.tsx", import.meta.url),
    "utf8",
  );
  const mainLayout = readFileSync(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8");
  const session = readFileSync(new URL("../src/pages/Session/Session.tsx", import.meta.url), "utf8");
  const activity = readFileSync(
    new URL("../src/components/timeline/DailyActivitySection.tsx", import.meta.url),
    "utf8",
  );
  const analytics = readFileSync(new URL("../src/pages/Analytics/Analytics.tsx", import.meta.url), "utf8");

  for (const route of ["ManagerView", "PlaybookView", "IncidentLabView", "ApiGovernanceView", "GlossaryView"]) {
    assert.match(app, new RegExp(`const ${route} = lazy\\(\\(\\) => import\\(`));
  }
  assert.match(app, /<Suspense fallback={<PageLoading \/>}>/);
  assert.match(mainLayout, /lazy\(\(\) => import\("\.\.\/components\/conflicts\/ConflictDrawer"\)\)/);
  assert.match(concept, /const PracticeSection = lazy/);
  assert.match(concept, /const LessonChallengeCard = lazy/);
  assert.doesNotMatch(home, /services\/exerciseService/);
  assert.doesNotMatch(lessonChallenge, /services\/exerciseService/);
  assert.match(session, /sessionStorage/);
  assert.match(session, /não sincroniza com outros dispositivos/);
  assert.match(activity, /Conclua uma aula, responda a um exercício ou faça uma revisão/);
  assert.match(activity, /Abrir Jornada/);
  assert.match(analytics, /aulas concluídas/);
  assert.match(analytics, /Tempo de foco/);
  assert.match(analytics, /Tempo de vídeo assistido/);
});
