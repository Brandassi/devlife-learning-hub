import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createServer } from "vite";

const root = new URL("..", import.meta.url).pathname;

class MemoryStorage {
  map = new Map();
  onMutate = null;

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
    const oldValue = this.getItem(key);
    const nextValue = String(value);
    this.map.set(key, nextValue);
    this.onMutate?.(key, oldValue, nextValue);
  }

  removeItem(key) {
    const oldValue = this.getItem(key);
    this.map.delete(key);
    if (oldValue !== null) {
      this.onMutate?.(key, oldValue, null);
    }
  }

  clear() {
    this.map.clear();
  }
}

async function createIsolatedAppInstance() {
  return createServer({
    root,
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
}

test("[#1] opening local-mp4 tab never pre-populates pairings or overwrites course lessons on save", async () => {
  process.env.VITE_STORAGE_MODE = "local";
  const local = new MemoryStorage();
  const session = new MemoryStorage();

  globalThis.window = {
    localStorage: local,
    sessionStorage: session,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {},
    confirm: () => true,
    location: { origin: "http://127.0.0.1:5173", assign() {} },
  };
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    visibilityState: "visible",
  };

  const modalSource = await readFile(
    new URL("../src/components/courses/CourseCreateModal.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    modalSource,
    /localAssets\.slice\(0,\s*4\)/,
    "CourseCreateModal must never pre-populate 4 local .mp4 rows on open",
  );
  assert.match(modalSource, /useState<LocalVideoPairingRow\[\]>\(\[\]\)/);
  assert.match(modalSource, /setLocalPairings\(\[\]\)/);
  assert.match(modalSource, /Vincular à estrutura/);

  const vite = await createIsolatedAppInstance();
  try {
    const identity = await vite.ssrLoadModule("/src/platform/identity/session.ts");
    identity.setSessionProvider({
      current: () => ({ userId: "audit-course-editor" }),
      subscribe: () => () => {},
    });
    const courses = await vite.ssrLoadModule("/src/services/courseService.ts");

    // 1. Creating a course after visiting local-mp4 tab without clicking Auto-parear/Adicionar/Vincular
    const emptySubmission = courses.resolveCourseEditorSubmission({
      draftId: "custom-new-draft",
      initialCourse: null,
      modules: [],
      lessons: [],
    });
    assert.equal(emptySubmission.ok, true);
    assert.deepEqual(emptySubmission.lessons, []);
    assert.equal(emptySubmission.videoSource, "youtube-playlist");

    const createdDraft = courses.createCourse({
      id: "custom-new-draft",
      title: "Trilha Nova Rascunho",
      category: "Backend",
      description: "Criada após visitar aba local sem parear vídeos.",
      modules: emptySubmission.modules,
      lessons: emptySubmission.lessons,
      videoSource: emptySubmission.videoSource,
    });
    assert.equal(createdDraft.lessonsCount, 0);
    assert.equal(createdDraft.status, "DRAFT");

    // 2. Editing an existing YouTube course after opening local-mp4 tab without linking any local files
    const existingCourseId = "custom-youtube-existing";
    const module1 = {
      id: `${existingCourseId}--module--1`,
      title: "Fundamentos",
      order: 1,
      lessonIds: [`${existingCourseId}--lesson--NZDzuve7kho`, `${existingCourseId}--lesson--j7V2JfNfZTs`],
    };
    const existingLessons = [
      {
        id: `${existingCourseId}--lesson--NZDzuve7kho`,
        order: 1,
        title: "Aula 01 - Introdução",
        moduleId: module1.id,
        moduleTitle: module1.title,
        source: "youtube-playlist",
        videoId: "NZDzuve7kho",
        videoUrl: "https://www.youtube-nocookie.com/embed/NZDzuve7kho?playsinline=1&rel=0",
      },
      {
        id: `${existingCourseId}--lesson--j7V2JfNfZTs`,
        order: 2,
        title: "Aula 02 - Conclusão",
        moduleId: module1.id,
        moduleTitle: module1.title,
        source: "youtube-playlist",
        videoId: "j7V2JfNfZTs",
        videoUrl: "https://www.youtube-nocookie.com/embed/j7V2JfNfZTs?playsinline=1&rel=0",
      },
    ];

    const initialCourse = courses.createCourse({
      id: existingCourseId,
      title: "Java SE YouTube",
      category: "Backend",
      description: "Curso com aulas YouTube.",
      modules: [module1],
      lessons: existingLessons,
      videoSource: "youtube-playlist",
    });

    const editedSubmission = courses.resolveCourseEditorSubmission({
      draftId: initialCourse.id,
      initialCourse,
      modules: initialCourse.modules,
      lessons: initialCourse.lessons,
    });
    assert.equal(editedSubmission.ok, true);
    assert.equal(editedSubmission.videoSource, "youtube-playlist");
    assert.deepEqual(
      editedSubmission.lessons.map((item) => ({ id: item.id, title: item.title, videoId: item.videoId })),
      existingLessons.map((item) => ({ id: item.id, title: item.title, videoId: item.videoId })),
    );

    const saved = courses.updateCourse(initialCourse.id, {
      id: initialCourse.id,
      title: "Java SE YouTube Revisado",
      category: "Backend",
      description: "Descrição atualizada após abrir aba de vídeos locais.",
      modules: editedSubmission.modules,
      lessons: editedSubmission.lessons,
      videoSource: editedSubmission.videoSource,
    });
    assert.equal(saved.lessonsCount, 2);
    assert.deepEqual(
      saved.lessons?.map((item) => item.id),
      existingLessons.map((item) => item.id),
    );

    // 3. Explicit linking only accepts verified available .mp4 files
    const linked = courses.buildLinkedLocalLessons({
      draftId: existingCourseId,
      currentModules: [module1],
      currentLessons: existingLessons,
      pairings: [
        { id: "row-1", title: "Vídeo Real", file: "real.mp4" },
        { id: "row-2", title: "Falso Positivo", file: "inexistente.mp4" },
      ],
      availableFiles: new Set(["real.mp4"]),
      replace: false,
    });
    assert.equal(linked.lessons.length, 3);
    assert.equal(linked.lessons[2].localFile, "real.mp4");
  } finally {
    await vite.close();
  }
});

test("[#7] videoManifest matches real public/videos files and videoService rejects SPA HTML 200/206 responses", async () => {
  const diskMp4Files = readdirSync(new URL("../public/videos", import.meta.url)).filter((name) =>
    name.endsWith(".mp4"),
  );
  const manifest = JSON.parse(
    readFileSync(new URL("../src/generated/videoManifest.json", import.meta.url), "utf8"),
  );
  assert.equal(
    Object.keys(manifest).length,
    diskMp4Files.length,
    "videoManifest.json must never list .mp4 entries missing from public/videos/",
  );

  const vite = await createIsolatedAppInstance();
  try {
    const videoService = await vite.ssrLoadModule("/src/services/videoService.ts");
    const courseService = await vite.ssrLoadModule("/src/services/courseService.ts");

    if (diskMp4Files.length === 0) {
      assert.deepEqual(courseService.getLocalVideoAssets(), []);
    }

    const makeHeaders = (contentType) => ({
      get: (name) => (name.toLowerCase() === "content-type" ? contentType : null),
    });

    // SPA rewrite returning index.html with 200 or 206 Partial Content MUST be rejected
    const htmlBytes = new TextEncoder().encode("<!DOCTYPE html><html><body>SPA</body></html>");
    assert.equal(
      videoService.isPlayableVideoProbeResponse(
        { ok: true, status: 206, headers: makeHeaders("text/html; charset=utf-8") },
        htmlBytes,
      ),
      false,
    );
    assert.equal(
      videoService.isPlayableVideoProbeResponse(
        { ok: true, status: 200, headers: makeHeaders("text/html") },
      ),
      false,
    );
    assert.equal(
      videoService.isPlayableVideoProbeResponse(
        { ok: false, status: 404, headers: makeHeaders("video/mp4") },
      ),
      false,
    );

    // Valid MP4 header box ("....ftypisom") with video/mp4 Content-Type is accepted
    const mp4Header = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    ]);
    assert.equal(
      videoService.isPlayableVideoProbeResponse(
        { ok: true, status: 206, headers: makeHeaders("video/mp4") },
        mp4Header,
      ),
      true,
    );

    const candidates = [
      { file: "spa-fallback-206.mp4", url: "/videos/spa-fallback-206.mp4" },
      { file: "missing-404.mp4", url: "/videos/missing-404.mp4" },
      { file: "head-405-html-206.mp4", url: "/videos/head-405-html-206.mp4" },
      { file: "valid-real.mp4", url: "/videos/valid-real.mp4" },
    ];

    const fakeFetch = async (url, init) => {
      if (url.endsWith("spa-fallback-206.mp4")) {
        return {
          ok: true,
          status: 206,
          headers: makeHeaders("text/html; charset=utf-8"),
          arrayBuffer: async () => htmlBytes.buffer,
        };
      }
      if (url.endsWith("missing-404.mp4")) {
        return {
          ok: false,
          status: 404,
          headers: makeHeaders("text/plain"),
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      if (url.endsWith("head-405-html-206.mp4")) {
        if (init?.method === "HEAD") {
          return { ok: false, status: 405, headers: makeHeaders("text/plain") };
        }
        return {
          ok: true,
          status: 206,
          headers: makeHeaders("application/octet-stream"),
          arrayBuffer: async () => htmlBytes.buffer,
        };
      }
      if (init?.method === "HEAD") {
        return { ok: true, status: 200, headers: makeHeaders("video/mp4") };
      }
      return {
        ok: true,
        status: 206,
        headers: makeHeaders("video/mp4"),
        arrayBuffer: async () => mp4Header.buffer,
      };
    };

    const available = await videoService.filterAvailableLocalVideos(candidates, fakeFetch);
    assert.deepEqual(available.map((item) => item.file), ["valid-real.mp4"]);
  } finally {
    await vite.close();
  }
});

test("[#2] restoring a backup (0 lessons, 0 reviews, 1 note) updates all caches and scoped keys before and after reload", async () => {
  process.env.VITE_STORAGE_MODE = "local";
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const windowListeners = new Map();
  let reloadCount = 0;

  local.setItem("devlife.owner.v1", "student-restore");

  globalThis.window = {
    localStorage: local,
    sessionStorage: session,
    addEventListener(type, fn) {
      const set = windowListeners.get(type) ?? new Set();
      set.add(fn);
      windowListeners.set(type, set);
    },
    removeEventListener(type, fn) {
      windowListeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      for (const fn of windowListeners.get(event.type) ?? []) {
        fn(event);
      }
      return true;
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {},
    location: {
      origin: "http://127.0.0.1:5173",
      reload: () => {
        reloadCount += 1;
      },
      assign() {},
    },
  };
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    visibilityState: "visible",
  };

  const viteBeforeReload = await createIsolatedAppInstance();
  try {
    const identity = await viteBeforeReload.ssrLoadModule("/src/platform/identity/session.ts");
    identity.setSessionProvider({
      current: () => ({ userId: "student-restore" }),
      subscribe: () => () => {},
    });

    const generated = await viteBeforeReload.ssrLoadModule("/src/services/generatedData.ts");
    const exercises = await viteBeforeReload.ssrLoadModule("/src/services/exerciseService.ts");
    const progress = await viteBeforeReload.ssrLoadModule("/src/services/progressService.ts");
    const review = await viteBeforeReload.ssrLoadModule("/src/services/reviewService.ts");
    const practice = await viteBeforeReload.ssrLoadModule("/src/services/practiceService.ts");
    const notes = await viteBeforeReload.ssrLoadModule("/src/services/conceptNotesService.ts");
    const backupValidation = await viteBeforeReload.ssrLoadModule("/src/persistence/backupValidation.ts");
    const backupService = await viteBeforeReload.ssrLoadModule("/src/persistence/backupService.ts");
    const { BACKUP_VERSION } = await viteBeforeReload.ssrLoadModule("/src/persistence/schema.ts");

    const [firstConcept, secondConcept] = generated.concepts;
    const [firstExercise] = exercises.getAllExercises();

    // Populate pre-restore state with completed lessons, YouTube resume, review, exercise, and notes + draft
    progress.recordVideoProgress(firstConcept.id, 100, 100);
    progress.recordVideoProgress(secondConcept.id, 100, 100);
    progress.recordYouTubePosition(firstConcept.id, "NZDzuve7kho", 45, 120);
    review.completeReview(firstConcept.id, { correct: 3, total: 3 });
    practice.submitAnswer(firstExercise, firstExercise.correctAnswer ?? "a");
    notes.saveNotes(firstConcept.id, "Nota antiga 1");
    notes.saveNotes(secondConcept.id, "Nota antiga 2");
    notes.saveDraftNotes(firstConcept.id, "Rascunho antigo pendente");
    local.setItem("devlife.progress.v1", JSON.stringify({ completedConceptIds: [firstConcept.id] }));

    const summaryBefore = await backupService.getCurrentSummary();
    assert.equal(summaryBefore.conceptsCompleted, 2);
    assert.equal(summaryBefore.reviewRecords, 1);
    assert.equal(summaryBefore.notes, 2);
    assert.ok(
      local.getItem("devlife.progress.v2:student-restore:java-se-completo") !== null,
      "scoped progress key exists before restore",
    );

    const observedRestoreSummaries = [];
    const unsubscribeRestore = backupService.subscribeToBackupRestore((summary) => {
      observedRestoreSummaries.push(summary);
    });

    // Import backup with 0 lessons, 0 reviews, 0 exercises, 1 note
    const targetBackupJson = JSON.stringify({
      version: BACKUP_VERSION,
      createdAt: "2026-12-28T12:00:00.000Z",
      progress: { lastConceptId: null, concepts: {} },
      timeline: { lessons: [] },
      reviews: { history: {}, schedule: {} },
      practice: { results: {} },
      mastery: { snapshotAt: "2026-12-28T12:00:00.000Z", concepts: {} },
      notes: { concepts: { [firstConcept.id]: "Única anotação restaurada" } },
    });
    const parsed = backupValidation.parseBackup(targetBackupJson, {
      conceptIds: new Set(generated.concepts.map((c) => c.id)),
      exerciseIds: new Set(exercises.getAllExercises().map((e) => e.id)),
    });

    const outcome = await backupService.restoreBackup(parsed, { saveCopy: false, reload: false });
    unsubscribeRestore();

    assert.equal(reloadCount, 0);
    assert.equal(outcome.summary.conceptsCompleted, 0);
    assert.equal(outcome.summary.reviewRecords, 0);
    assert.equal(outcome.summary.exerciseRecords, 0);
    assert.equal(outcome.summary.notes, 1);
    assert.equal(observedRestoreSummaries.at(-1)?.conceptsCompleted, 0);
    assert.equal(observedRestoreSummaries.at(-1)?.reviewRecords, 0);
    assert.equal(observedRestoreSummaries.at(-1)?.notes, 1);

    // Pre-reload in-memory caches MUST already reflect the restored backup
    const summaryPreReload = await backupService.getCurrentSummary();
    assert.deepEqual(
      {
        conceptsCompleted: summaryPreReload.conceptsCompleted,
        reviewRecords: summaryPreReload.reviewRecords,
        exerciseRecords: summaryPreReload.exerciseRecords,
        notes: summaryPreReload.notes,
      },
      { conceptsCompleted: 0, reviewRecords: 0, exerciseRecords: 0, notes: 1 },
    );
    assert.equal(progress.getProgressSnapshot().completedIds.size, 0);
    assert.equal(progress.getVideoProgress(firstConcept.id), null);
    assert.equal(review.getConceptReview(firstConcept.id).reviewCount, 0);
    assert.equal(practice.getExerciseResult(firstExercise.id), null);
    assert.deepEqual(notes.listNotes(), [
      { conceptId: firstConcept.id, notes: "Única anotação restaurada" },
    ]);
    assert.equal(notes.loadDraftNotes(firstConcept.id), null);
    assert.equal(local.getItem("devlife.progress.v1"), null);

    // Simulate browser firing pagehide right as reload starts: nothing stale may be flushed back
    globalThis.window.dispatchEvent(new Event("pagehide"));
  } finally {
    await viteBeforeReload.close();
  }

  // Simulate full browser reload with fresh module instances reading the persisted localStorage
  windowListeners.clear();
  const viteAfterReload = await createIsolatedAppInstance();
  try {
    const identityAfter = await viteAfterReload.ssrLoadModule("/src/platform/identity/session.ts");
    identityAfter.setSessionProvider({
      current: () => ({ userId: "student-restore" }),
      subscribe: () => () => {},
    });

    const progressAfter = await viteAfterReload.ssrLoadModule("/src/services/progressService.ts");
    const reviewAfter = await viteAfterReload.ssrLoadModule("/src/services/reviewService.ts");
    const notesAfter = await viteAfterReload.ssrLoadModule("/src/services/conceptNotesService.ts");
    const backupAfter = await viteAfterReload.ssrLoadModule("/src/persistence/backupService.ts");

    const summaryPostReload = await backupAfter.getCurrentSummary();
    assert.deepEqual(
      {
        conceptsCompleted: summaryPostReload.conceptsCompleted,
        reviewRecords: summaryPostReload.reviewRecords,
        exerciseRecords: summaryPostReload.exerciseRecords,
        notes: summaryPostReload.notes,
      },
      { conceptsCompleted: 0, reviewRecords: 0, exerciseRecords: 0, notes: 1 },
    );
    assert.equal(progressAfter.getProgressSnapshot().completedIds.size, 0);
    assert.equal(reviewAfter.countReviewsSince(0), 0);
    assert.equal(notesAfter.listNotes().length, 1);
    assert.equal(backupAfter.peekRestoreResult()?.summary.conceptsCompleted, 0);
    assert.equal(backupAfter.peekRestoreResult()?.summary.notes, 1);
  } finally {
    await viteAfterReload.close();
  }
});

test("[#3] ConceptNotes and StudyNotesView separate destructive confirmation spatially and enforce transient disabled cooldown", async () => {
  const [conceptNotesSrc, studyNotesSrc, cssSrc] = await Promise.all([
    readFile(new URL("../src/components/knowledge/ConceptNotes.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/StudyNotes/StudyNotesView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/index.css", import.meta.url), "utf8"),
  ]);

  // ConceptNotes: trigger and confirmation live in distinct branches, Cancelar comes before Confirmar limpeza,
  // and Confirmar limpeza starts disabled with CLEAR_CONFIRM_COOLDOWN_MS + timestamp guard.
  assert.match(conceptNotesSrc, /CLEAR_CONFIRM_COOLDOWN_MS\s*=\s*\d+/);
  assert.match(conceptNotesSrc, /!confirmClear\s*\?\s*\(/);
  assert.match(conceptNotesSrc, /className="notes__confirm"/);
  assert.match(conceptNotesSrc, /disabled=\{!clearArmed\}/);
  assert.match(conceptNotesSrc, /!confirmClear\s*\|\|\s*!clearArmed\s*\|\|\s*Date\.now\(\)\s*<\s*clearArmedAt\.current/);
  const conceptCancelIdx = conceptNotesSrc.indexOf("onClick={cancelClear}");
  const conceptConfirmIdx = conceptNotesSrc.indexOf("onClick={handleClear}");
  assert.ok(
    conceptCancelIdx > 0 && conceptConfirmIdx > conceptCancelIdx,
    "ConceptNotes places Cancelar before Confirmar limpeza so the confirm action is spatially offset",
  );

  // StudyNotesView: quick-note clear and question delete both enforce DESTRUCTIVE_CONFIRM_COOLDOWN_MS,
  // disabled={!clearNoteArmed} / disabled={!deleteQuestionArmed}, and Cancelar before destructive confirm.
  assert.match(studyNotesSrc, /DESTRUCTIVE_CONFIRM_COOLDOWN_MS\s*=\s*\d+/);
  assert.match(studyNotesSrc, /Confirmar limpeza das anotações rápidas/);
  assert.match(studyNotesSrc, /disabled=\{!clearNoteArmed\}/);
  assert.match(studyNotesSrc, /disabled=\{!deleteQuestionArmed\}/);
  assert.match(
    studyNotesSrc,
    /!confirmClearNote\s*\|\|\s*!clearNoteArmed\s*\|\|\s*Date\.now\(\)\s*<\s*clearNoteArmedAt\.current/,
  );
  const diaryCancelIdx = studyNotesSrc.indexOf("onClick={cancelClearQuickNote}");
  const diaryConfirmIdx = studyNotesSrc.indexOf("onClick={() => void confirmClearQuickNote()}");
  assert.ok(
    diaryCancelIdx > 0 && diaryConfirmIdx > diaryCancelIdx,
    "StudyNotesView places Cancelar before Confirmar limpeza",
  );

  // CSS spatial separation rules
  assert.match(cssSrc, /\.notes__clear-actions--spaced\s*\{[^}]*justify-content:\s*space-between/s);
  assert.match(cssSrc, /\.notes__clear-confirm\s*\{[^}]*margin-left:\s*auto/s);
  assert.match(cssSrc, /\.study-notes-confirm--spaced\s*\{[^}]*justify-content:\s*space-between/s);
  assert.match(cssSrc, /\.study-notes-confirm__danger\s*\{[^}]*margin-left:\s*auto/s);
});

test("[#4] signing out in Tab A immediately ends auth state, hides personal notes in MainLayout, and redirects Tab B to /login", async () => {
  process.env.VITE_STORAGE_MODE = "local";
  const sharedLocalStorage = new MemoryStorage();
  const channelsByName = new Map();

  let currentTabContext = null;

  class SimulatedBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.ownerTab = currentTabContext;
      this.onmessage = null;
      const peers = channelsByName.get(name) ?? new Set();
      peers.add(this);
      channelsByName.set(name, peers);
    }

    postMessage(data) {
      const peers = channelsByName.get(this.name) ?? new Set();
      const previousWindow = globalThis.window;
      for (const peer of peers) {
        if (peer !== this && typeof peer.onmessage === "function") {
          if (peer.ownerTab) {
            globalThis.window = peer.ownerTab.win;
          }
          peer.onmessage({ data: structuredClone(data) });
        }
      }
      globalThis.window = previousWindow;
    }

    close() {
      channelsByName.get(this.name)?.delete(this);
    }
  }

  const tabs = [];
  function createTabWindow() {
    const tabSessionStorage = new MemoryStorage();
    const listeners = new Map();
    const navigations = [];
    const win = {
      localStorage: sharedLocalStorage,
      sessionStorage: tabSessionStorage,
      navigations,
      addEventListener(type, fn) {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(event) {
        for (const fn of listeners.get(event.type) ?? []) {
          fn(event);
        }
        return true;
      },
      setTimeout: (fn) => {
        fn();
        return 0;
      },
      clearTimeout() {},
      setInterval: () => 0,
      clearInterval() {},
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      location: {
        hostname: "127.0.0.1",
        origin: "http://127.0.0.1:5173",
        pathname: "/study-notes",
        search: "",
        assign: (url) => navigations.push(url),
      },
    };
    const tab = { win, listeners, navigations };
    tabs.push(tab);
    return tab;
  }

  let activeActingTab = null;
  sharedLocalStorage.onMutate = (key, oldValue, newValue) => {
    const previousWindow = globalThis.window;
    for (const tab of tabs) {
      if (tab === activeActingTab) continue;
      globalThis.window = tab.win;
      for (const fn of tab.listeners.get("storage") ?? []) {
        fn({ key, oldValue, newValue, storageArea: sharedLocalStorage });
      }
    }
    globalThis.window = previousWindow;
  };

  globalThis.BroadcastChannel = SimulatedBroadcastChannel;
  globalThis.document = {
    title: "",
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }),
    createTextNode: () => ({}),
    head: { appendChild() {} },
    body: { appendChild() {} },
    getElementsByTagName: () => [],
    getElementById: () => null,
    addEventListener() {},
    removeEventListener() {},
    visibilityState: "visible",
  };

  const tabA = createTabWindow();
  const tabB = createTabWindow();
  const viteTabA = await createIsolatedAppInstance();
  const viteTabB = await createIsolatedAppInstance();

  try {
    // Boot Tab A and sign in
    globalThis.window = tabA.win;
    currentTabContext = tabA;
    activeActingTab = tabA;
    const sessionA = await viteTabA.ssrLoadModule("/src/platform/auth/sessionService.ts");
    const authA = await viteTabA.ssrLoadModule("/src/platform/auth/authenticationService.ts");
    sessionA.startSessionWatch();
    await authA.signIn({ identifier: "brandassi", password: "devlife", remember: true });
    assert.equal(sessionA.getAuthState().status, "authenticated");

    // Boot Tab B (same browser, already signed in) and verify MainLayout renders personal content
    globalThis.window = tabB.win;
    currentTabContext = tabB;
    activeActingTab = tabB;
    const sessionB = await viteTabB.ssrLoadModule("/src/platform/auth/sessionService.ts");
    const platformB = await viteTabB.ssrLoadModule("/src/platform/identity/session.ts");
    const { default: RouteGuardB } = await viteTabB.ssrLoadModule("/src/components/auth/RouteGuard.tsx");
    const { default: MainLayoutB } = await viteTabB.ssrLoadModule("/src/layouts/MainLayout.tsx");
    await sessionB.restoreSession();
    sessionB.startSessionWatch();
    assert.equal(sessionB.getAuthState().status, "authenticated");
    assert.equal(platformB.getPlatformSession().authentication, "local");

    const guardedHtmlWhileSignedIn = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/study-notes"] },
        React.createElement(
          Routes,
          null,
          React.createElement(
            Route,
            { element: React.createElement(RouteGuardB) },
            React.createElement(Route, {
              path: "/study-notes",
              element: React.createElement("p", null, "Nota pessoal confidencial da aba B"),
            }),
          ),
        ),
      ),
    );
    assert.match(guardedHtmlWhileSignedIn, /Nota pessoal confidencial da aba B/);

    // Sign out on Tab A ONLY (even if session was only in sessionStorage / BroadcastChannel)
    globalThis.window = tabA.win;
    activeActingTab = tabA;
    await sessionA.signOut();

    // Tab A AND Tab B must both immediately be anonymous and redirected to /login
    assert.deepEqual(tabA.navigations, ["/login"]);
    assert.equal(sessionB.getAuthState().status, "anonymous");
    assert.equal(platformB.getPlatformSession().authentication, "none");
    assert.deepEqual(tabB.navigations, ["/login"]);

    // Rendering MainLayout and RouteGuard in Tab B now hides all personal notes/content immediately
    globalThis.window = tabB.win;
    const htmlAfterTabALogout = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/study-notes"] },
        React.createElement(
          MainLayoutB,
          null,
          React.createElement("p", null, "Nota pessoal confidencial da aba B"),
        ),
      ),
    );
    assert.doesNotMatch(htmlAfterTabALogout, /Nota pessoal confidencial da aba B/);
    assert.match(htmlAfterTabALogout, /data-auth-state="signed-out"/);

    // Also verify storage-event fallback when BroadcastChannel is unavailable
    delete globalThis.BroadcastChannel;
    tabA.navigations.length = 0;
    tabB.navigations.length = 0;

    globalThis.window = tabA.win;
    activeActingTab = tabA;
    await authA.signIn({ identifier: "estudante", password: "devlife", remember: true });

    globalThis.window = tabB.win;
    activeActingTab = tabB;
    await sessionB.restoreSession();
    assert.equal(sessionB.getAuthState().status, "authenticated");

    globalThis.window = tabA.win;
    activeActingTab = tabA;
    await sessionA.signOut();

    assert.equal(sessionB.getAuthState().status, "anonymous");
    assert.deepEqual(tabB.navigations, ["/login"]);
  } finally {
    await viteTabA.close();
    await viteTabB.close();
  }
});
