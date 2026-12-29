import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

const root = new URL("..", import.meta.url).pathname;

class MemoryStorage {
  map = new Map();

  get length() {
    return this.map.size;
  }

  key(index) {
    return [...this.map.keys()][index] ?? null;
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  setItem(key, value) {
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.map.delete(key);
  }

  clear() {
    this.map.clear();
  }
}

const local = new MemoryStorage();
const session = new MemoryStorage();

globalThis.window = {
  localStorage: local,
  sessionStorage: session,
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => true,
  requestAnimationFrame: (cb) => {
    cb(0);
    return 1;
  },
  cancelAnimationFrame() {},
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval() {},
  scrollTo() {},
  location: { origin: "http://127.0.0.1:5173", assign() {} },
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  visibilityState: "visible",
};

const vite = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

const identity = await vite.ssrLoadModule("/src/platform/identity/session.ts");
identity.setSessionProvider({
  current: () => ({ userId: "local" }),
  subscribe: () => () => {},
});

const scrollHook = await vite.ssrLoadModule("/src/hooks/useScrollToHash.ts");
const paletteModel = await vite.ssrLoadModule("/src/components/navigation/commandPaletteModel.ts");
const courses = await vite.ssrLoadModule("/src/services/courseService.ts");
const notes = await vite.ssrLoadModule("/src/services/conceptNotesService.ts");
const searchService = await vite.ssrLoadModule("/src/services/searchService.ts");
const glossaryService = await vite.ssrLoadModule("/src/services/apprenticeGlossaryService.ts");
const playbookService = await vite.ssrLoadModule("/src/services/architecturePlaybookService.ts");
const incidentService = await vite.ssrLoadModule("/src/services/incidentLabService.ts");
const drillService = await vite.ssrLoadModule("/src/services/drillCardsService.ts");
const bridge = await vite.ssrLoadModule("/src/services/studyNotesBridge.ts");

test.after(() => vite.close());

test.beforeEach(() => {
  local.clear();
  session.clear();
  local.setItem("devlife.owner.v1", "local");
  courses.setActiveCourse(courses.DEFAULT_COURSE_ID);
});

test("[#17, #19, #20] navigating to a route without hash resets window and main container scroll to (0, 0)", async () => {
  const layoutSource = await readFile(new URL("../src/layouts/MainLayout.tsx", import.meta.url), "utf8");
  assert.match(layoutSource, /if \(!location\.hash\)[\s\S]*?resetScrollPositionOnRouteChange\(location\.hash\)/);

  const scrollCalls = [];
  const mainEl = { scrollTop: 640 };
  const fakeDoc = {
    documentElement: { scrollTop: 920 },
    body: { scrollTop: 920 },
    getElementById: (id) => (id === "main-content" ? mainEl : null),
  };
  const fakeWin = {
    scrollTo: (...args) => scrollCalls.push(args),
  };

  // With hash: must NOT reset scroll to top
  scrollHook.resetScrollPositionOnRouteChange("#pratica", fakeWin, fakeDoc);
  assert.equal(scrollCalls.length, 0);
  assert.equal(mainEl.scrollTop, 640);

  // Without hash (e.g. Glossary, mobile StudyNotes, ApiGovernance from Analytics): resets to top
  scrollHook.resetScrollPositionOnRouteChange("", fakeWin, fakeDoc);
  assert.equal(scrollCalls.length, 1);
  assert.deepEqual(scrollCalls[0], [{ top: 0, left: 0, behavior: "auto" }]);
  assert.equal(fakeDoc.documentElement.scrollTop, 0);
  assert.equal(fakeDoc.body.scrollTop, 0);
  assert.equal(mainEl.scrollTop, 0);
});

test("[#8, #25] Home practice shortcut targets #pratica and scrollToHashTarget waits for lazy sections to settle", async () => {
  const [homeSource, conceptSource] = await Promise.all([
    readFile(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Concept/Concept.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(homeSource, /const shortcutLesson = activeLesson \?\? path\[0\] \?\? null/);
  assert.match(homeSource, /paths\.concept\(shortcutLesson\.id,\s*"practice"\)/);
  assert.match(conceptSource, /void import\("\.\.\/\.\.\/components\/practice\/PracticeSection"\)/);

  const elements = new Map();
  const scrollAlignments = [];
  let mutationCallback = null;
  const winListeners = new Map();

  const previousMutationObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class FakeMutationObserver {
    constructor(cb) {
      mutationCallback = cb;
    }
    observe() {}
    disconnect() {
      mutationCallback = null;
    }
  };

  try {
    const fakeDoc = {
      body: {},
      getElementById: (id) => elements.get(id) ?? null,
    };
    const fakeWin = {
      requestAnimationFrame: (cb) => {
        cb(0);
        return 1;
      },
      cancelAnimationFrame() {},
      setTimeout: () => 99,
      clearTimeout() {},
      addEventListener: (name, cb) => winListeners.set(name, cb),
      removeEventListener: (name) => winListeners.delete(name),
    };

    // Frame 0: #pratica is still suspended
    const cleanup = scrollHook.scrollToHashTarget("#pratica", fakeDoc, fakeWin);
    assert.equal(scrollAlignments.length, 0);
    assert.equal(typeof mutationCallback, "function");

    // Frame 1: PracticeSection mounts #pratica
    elements.set("pratica", {
      scrollIntoView: (opts) => scrollAlignments.push(opts),
    });
    mutationCallback();
    assert.equal(scrollAlignments.length, 1);
    assert.deepEqual(scrollAlignments[0], { block: "start" });

    // Frame 2: LessonChallengeCard mounts above #pratica causing layout shift -> re-aligns
    mutationCallback();
    assert.equal(scrollAlignments.length, 2);

    // User wheel interaction stops automatic alignment immediately
    winListeners.get("wheel")?.();
    assert.equal(mutationCallback, null);
    cleanup?.();
  } finally {
    globalThis.MutationObserver = previousMutationObserver;
  }
});

test("[#28] INC-CB-105 hotfix Playbook button links directly to its matching Playbook chapter", async () => {
  const incidentViewSource = (
    await Promise.all([
      readFile(new URL("../src/pages/IncidentLab/IncidentLabView.tsx", import.meta.url), "utf8"),
      readFile(new URL("../src/pages/IncidentLab/components/incidentLabUi.ts", import.meta.url), "utf8"),
      readFile(new URL("../src/pages/IncidentLab/components/IncidentPostMortem.tsx", import.meta.url), "utf8"),
    ])
  ).join("\n");
  const inc105 = incidentService
    .getIncidentScenarios()
    .find((scenario) => scenario.ticketNumber === "INC-CB-105");

  assert.ok(inc105, "INC-CB-105 exists in the catalog");
  const chapter = playbookService.PLAYBOOK_CHAPTERS.find(
    (item) => item.moduleId === inc105.relatedPlaybookModule,
  );
  assert.ok(chapter, `Playbook chapter exists for module "${inc105.relatedPlaybookModule}"`);

  assert.match(
    incidentViewSource,
    /function resolvePlaybookChapterHref\(moduleId: string\): string[\s\S]*?\?modulo=\$\{encoded\}#playbook-chapter-\$\{encoded\}/,
  );
  assert.match(
    incidentViewSource,
    /to=\{resolvePlaybookChapterHref\((?:activeScenario|scenario)\.relatedPlaybookModule\)\}[\s\S]*?Ver capítulo no Playbook/,
  );
});

test("[#12, #38] Ctrl+K shows loading state, never announces premature empty state, and blocks stale Enter execution", async () => {
  const paletteSource = await readFile(
    new URL("../src/components/navigation/CommandPalette.tsx", import.meta.url),
    "utf8",
  );

  // 1. User had "play" settled and just typed "recursividade" (debounce pending)
  const whileDebouncing = paletteModel.derivePaletteSearchState({
    query: "recursividade",
    debouncedQuery: "play",
    learner: true,
    knowledgeLoading: false,
    resultCount: 0,
  });
  assert.equal(whileDebouncing.isSearching, true);
  assert.equal(whileDebouncing.showEmptyState, false, "must not show empty state before search settles");
  assert.equal(whileDebouncing.canExecuteSelection, false, "Enter must not execute stale previous result");
  assert.equal(whileDebouncing.liveStatusText, "Buscando resultados…");

  // 2. Debounce settled, async searchKnowledge still loading
  const whileLoading = paletteModel.derivePaletteSearchState({
    query: "recursividade",
    debouncedQuery: "recursividade",
    learner: true,
    knowledgeLoading: true,
    resultCount: 0,
  });
  assert.equal(whileLoading.isSearching, true);
  assert.equal(whileLoading.showEmptyState, false);
  assert.equal(whileLoading.canExecuteSelection, false);
  assert.equal(whileLoading.liveStatusText, "Buscando resultados…");

  // 3. Search finished with 0 results
  const settledEmpty = paletteModel.derivePaletteSearchState({
    query: "termoinexistente123",
    debouncedQuery: "termoinexistente123",
    learner: true,
    knowledgeLoading: false,
    resultCount: 0,
  });
  assert.equal(settledEmpty.isSearching, false);
  assert.equal(settledEmpty.showEmptyState, true);
  assert.equal(settledEmpty.canExecuteSelection, false);
  assert.equal(settledEmpty.liveStatusText, "Nenhum resultado");

  // 4. Search finished with 2 results
  const settledFound = paletteModel.derivePaletteSearchState({
    query: "recursividade",
    debouncedQuery: "recursividade",
    learner: true,
    knowledgeLoading: false,
    resultCount: 2,
  });
  assert.equal(settledFound.isSearching, false);
  assert.equal(settledFound.showEmptyState, false);
  assert.equal(settledFound.canExecuteSelection, true);
  assert.equal(settledFound.liveStatusText, "2 resultados");

  assert.match(paletteSource, /command-palette-loading/);
  assert.match(paletteSource, /!isQueryPending && typed \? contentItems : \[\]/);
  assert.match(paletteSource, /if \(!searchState\.canExecuteSelection\) return;/);
});

test("[#13] selecting a result in mobile search closes both CommandPalette and the mobile Sidebar drawer", async () => {
  const [providerSrc, paletteSrc, sidebarSrc] = await Promise.all([
    readFile(new URL("../src/components/search/CommandBarProvider.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation/CommandPalette.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation/Sidebar.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(providerSrc, /notifySelection/);
  assert.match(paletteSrc, /onSelect\(\);\s*onClose\(\);/);
  assert.match(sidebarSrc, /const \{ open: openPalette, selectionVersion \} = useCommandBar\(\)/);
  assert.match(
    sidebarSrc,
    /const isMobileOpen =\s*mobileMenu\.open &&\s*mobileMenu\.selectionVersion === selectionVersion &&\s*mobileMenu\.routeKey === routeKey/,
  );
});

test("[#11] Home/global search indexes lessons, modules, and notes of active custom courses", async () => {
  const courseId = "custom-kafka-search-course";
  const moduleId = `${courseId}--module--mensageria`;
  const lessonId = `${courseId}--lesson--NZDzuve7kho`;

  courses.createCourse({
    id: courseId,
    title: "Arquitetura Event-Driven Corporativa",
    category: "Arquitetura",
    level: "Intermediário",
    description: "Mensageria assíncrona com consumidores idempotentes.",
    modules: [
      {
        id: moduleId,
        title: "Mensageria Resiliente",
        order: 1,
        lessonIds: [lessonId],
      },
    ],
    lessons: [
      {
        id: lessonId,
        order: 1,
        title: "Consumidores Kafka e Dead Letter Queue",
        description: "Como isolar mensagens venenosas sem travar a partição.",
        moduleId,
        moduleTitle: "Mensageria Resiliente",
        source: "youtube-playlist",
        videoId: "NZDzuve7kho",
        videoUrl: "https://www.youtube-nocookie.com/embed/NZDzuve7kho?playsinline=1&rel=0",
      },
    ],
    videoSource: "youtube-playlist",
  });

  courses.setActiveCourse(courseId);
  notes.saveNotes(lessonId, "Lembrar de configurar retry exponencial antes da DLQ");

  const lessonSearch = await searchService.searchKnowledge("Consumidores Kafka");
  const paletteItems = paletteModel.buildKnowledgeItems(lessonSearch.groups);
  assert.ok(
    paletteItems.some(
      (item) =>
        item.typeLabel === "Aula" &&
        item.label === "Consumidores Kafka e Dead Letter Queue" &&
        item.target.kind === "route" &&
        item.target.to === `/concept/${encodeURIComponent(lessonId)}`,
    ),
    "custom course lesson is indexed in search and global palette",
  );

  const moduleSearch = await searchService.searchKnowledge("Mensageria Resiliente");
  assert.ok(
    moduleSearch.groups.some(
      (group) =>
        group.type === "area" &&
        group.results.some((r) => r.target.kind === "area" && r.target.areaId === moduleId),
    ),
    "custom course module is indexed in search",
  );

  const noteSearch = await searchService.searchKnowledge("retry exponencial");
  assert.ok(
    noteSearch.groups.some(
      (group) =>
        group.type === "note" &&
        group.results.some(
          (r) =>
            r.target.kind === "concept" &&
            r.target.conceptId === lessonId &&
            r.target.section === "notes",
        ),
    ),
    "notes written on custom course lessons are indexed in search",
  );

  courses.deleteCourse(courseId);
});

test("[#16, #23] Glossary preserves accented characters during typing and Playbook search never yanks scroll", async () => {
  const [glossaryViewSrc, playbookViewSrc] = await Promise.all([
    readFile(new URL("../src/pages/Glossary/GlossaryView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Playbook/PlaybookView.tsx", import.meta.url), "utf8"),
  ]);

  // #16: Glossary keeps unmodified local queryInput and guards IME/dead-key composition
  assert.match(glossaryViewSrc, /const \[queryInput, setQueryInput\] = useState\(urlQuery\)/);
  assert.match(glossaryViewSrc, /onCompositionStart=\{\(\) => \{\s*isComposingRef\.current = true;/);
  assert.match(glossaryViewSrc, /onCompositionEnd=\{\(event\) => \{\s*isComposingRef\.current = false;/);
  assert.match(glossaryViewSrc, /function changeQuery\(value: string\)\s*\{\s*setQueryInput\(value\);/);

  const accentedMatches = glossaryService.filterGlossaryTerms("idempotência", null);
  assert.ok(
    accentedMatches.some((term) => term.term === "Idempotência"),
    "accented query 'idempotência' matches Idempotência",
  );

  // #23: Playbook changeQuery does not overwrite 'modulo' or trigger scrollIntoView while typing/backspacing
  const changeQueryBlock = playbookViewSrc
    .split("function changeQuery(value: string)")[1]
    ?.split("function sectionHref")[0];
  assert.ok(changeQueryBlock);
  assert.match(changeQueryBlock, /shouldScrollSelectedModuleRef\.current = false/);
  assert.doesNotMatch(changeQueryBlock, /next\.set\("modulo"/);
  assert.match(playbookViewSrc, /if \(document\.activeElement === searchInputRef\.current\)\s*\{\s*return;\s*\}/);
});

test("[#5, #29, #15] Diary origin opens exact switch flashcard and INC-CB-101 ticket, and Glossary modal blocks double-click click-through", async () => {
  // #5: Flashcard origin preserves exact card id and opens it even when another card was visited last
  const allCards = drillService.getAllCards();
  const switchCard = allCards.find((card) => /switch/i.test(card.id) || /switch/i.test(card.question));
  const otherCard = allCards.find((card) => card.id !== switchCard?.id && card.category === "collections") ?? allCards[0];
  assert.ok(switchCard && otherCard && switchCard.id !== otherCard.id);

  const flashcardDraft = bridge.buildFlashcardDraft(switchCard);
  assert.equal(flashcardDraft.originUrl, `/drill-cards?card=${encodeURIComponent(switchCard.id)}`);

  // Simulate user later visiting `otherCard` in category "collections" with pendingOnly=true and mastering `switchCard`
  drillService.saveDrillCardsProgress({
    cardId: otherCard.id,
    category: "collections",
    pendingOnly: true,
  });
  drillService.saveCardMastery(switchCard.id, true);

  const openedFromDiary = drillService.resolveInitialDrillDeckState(switchCard.id);
  assert.equal(
    openedFromDiary.deck[openedFromDiary.index]?.id,
    switchCard.id,
    "opening ?card=<switchCard.id> lands on the exact switch card, not the last visited card",
  );

  // Legacy saved flashcard doubt without ?card= also resolves to switchCard
  assert.equal(
    bridge.resolveQuestionOriginUrl({ title: flashcardDraft.title, originUrl: "/drill-cards" }),
    `/drill-cards?card=${encodeURIComponent(switchCard.id)}`,
  );

  // #29: INC-CB-101 origin preserves exact scenario id (never falling back to daily INC-CB-105)
  const inc101 = incidentService
    .getIncidentScenarios()
    .find((scenario) => scenario.ticketNumber === "INC-CB-101");
  assert.ok(inc101);

  const incidentDraft = bridge.buildIncidentDraft(inc101);
  assert.equal(incidentDraft.originUrl, `/incidents?incidente=${encodeURIComponent(inc101.id)}`);
  assert.equal(
    bridge.resolveQuestionOriginUrl({ title: incidentDraft.title, originUrl: "/incidents" }),
    `/incidents?incidente=${encodeURIComponent(inc101.id)}`,
  );

  // #15: Glossary AddTermModal double-click guard + post-modal click shield
  const [addTermModalSrc, glossaryViewSrc] = await Promise.all([
    readFile(new URL("../src/pages/Glossary/AddTermModal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Glossary/GlossaryView.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(addTermModalSrc, /if \(inFlightRef\.current\)\s*\{\s*return;\s*\}/);
  assert.match(addTermModalSrc, /inFlightRef\.current = true;\s*setSubmitting\(true\);/);
  assert.match(addTermModalSrc, /type="submit" className="glossary-form__submit" disabled=\{submitting\} aria-busy=\{submitting\}/);
  assert.match(glossaryViewSrc, /MODAL_CLOSE_CLICK_SHIELD_MS/);
  assert.match(glossaryViewSrc, /onClickCapture=\{guardPostModalInteraction\}/);
  assert.match(glossaryViewSrc, /onMouseDownCapture=\{guardPostModalInteraction\}/);
});
