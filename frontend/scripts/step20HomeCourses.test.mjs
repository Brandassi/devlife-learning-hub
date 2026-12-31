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
    key: (index) => [...storage.keys()][index] ?? null,
    get length() {
      return storage.size;
    },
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

const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const courses = await vite.ssrLoadModule("/src/services/courseService.ts");
const session = await vite.ssrLoadModule("/src/platform/identity/session.ts");
const { concepts } = await vite.ssrLoadModule("/src/services/generatedData.ts");

test.after(() => vite.close());

test("the Home hero identifies the active course, module, next lesson, and real progress", async () => {
  const homePage = await readFile(
    new URL("../src/pages/Home/Home.tsx", import.meta.url),
    "utf8",
  );

  assert.match(homePage, /CURSO ATIVO · \{activeCourse\.title\.toUpperCase\(\)\}/);
  assert.match(homePage, /MÓDULO ATUAL · \{areaById\.get\(activeLesson\.areaId\)/);
  assert.match(homePage, /<h2>\{activeLesson\?\.title/);
  assert.match(homePage, /"Continuar aula"/);
  assert.match(homePage, /"Começar aula"/);
  assert.match(homePage, /aria-valuenow=\{progressPercent\}/);
});

test("course cards omit placeholder descriptions, keep one navigation action, and expose Edit + Delete on all courses with factory restore", async () => {
  const coursesPage = await readFile(
    new URL("../src/pages/Courses/Courses.tsx", import.meta.url),
    "utf8",
  );

  assert.equal(courses.hasUsefulCourseDescription("Descrição"), false);
  assert.equal(courses.hasUsefulCourseDescription(" Description "), false);
  assert.equal(courses.hasUsefulCourseDescription("Descrição do curso."), false);
  assert.equal(courses.hasUsefulCourseDescription(""), false);
  assert.equal(
    courses.hasUsefulCourseDescription("Formação em Java e arquitetura backend."),
    true,
  );
  assert.match(coursesPage, /hasUsefulCourseDescription\(course\.description\)/);

  const cardStart = coursesPage.indexOf("filteredCatalog.map((course)");
  const cardMarkup = coursesPage.slice(
    cardStart,
    coursesPage.indexOf("</Card>", cardStart),
  );
  assert.equal((cardMarkup.match(/fullWidth/g) ?? []).length, 1);
  assert.doesNotMatch(cardMarkup, /isCustom && \([\s\S]*?Excluir/, "Delete button must be available on all courses, not gated by isCustom");
  assert.match(cardMarkup, /Editar/);
  assert.match(cardMarkup, /isNativeCustomized && \([\s\S]*?Restaurar original/);
  assert.match(cardMarkup, /setConfirmState\(\{\s*kind:\s*"delete",\s*course\s*\}\)[\s\S]*?Excluir/);
  assert.match(coursesPage, /hasNativeChanges && \([\s\S]*?className="courses-restore-defaults-btn"[\s\S]*?Restaurar cursos padrão/);
});

test("learning progress remains isolated by user and course and is restored when returning", () => {
  const lessonId = concepts[0]?.id;
  assert.ok(lessonId);

  const providerFor = (userId) => ({
    current: () => ({ userId }),
    subscribe: () => () => {},
  });

  session.setSessionProvider(providerFor("student-a"));
  progress.setProgressCourseId(courses.DEFAULT_COURSE_ID);
  progress.recordVideoProgress(lessonId, 20, 100);
  progress.flushProgress();
  assert.equal(progress.getProgressSnapshot().userId, "student-a");
  assert.equal(progress.getVideoProgress(lessonId)?.currentTime, 20);

  session.setSessionProvider(providerFor("student-b"));
  assert.equal(progress.getVideoProgress(lessonId), null);
  progress.recordVideoProgress(lessonId, 40, 100);
  progress.flushProgress();
  assert.equal(progress.getVideoProgress(lessonId)?.currentTime, 40);

  session.setSessionProvider(providerFor("student-a"));
  assert.equal(progress.getVideoProgress(lessonId)?.currentTime, 20);

  progress.setProgressCourseId("another-course");
  assert.equal(progress.getProgressSnapshot().courseId, "another-course");
  assert.equal(progress.getVideoProgress(lessonId), null);
  progress.recordVideoProgress(lessonId, 60, 100);
  progress.flushProgress();

  progress.setProgressCourseId(courses.DEFAULT_COURSE_ID);
  assert.equal(progress.getVideoProgress(lessonId)?.currentTime, 20);
  assert.equal(
    storage.get(
      `devlife.progress.v2:student-a:${encodeURIComponent(courses.DEFAULT_COURSE_ID)}`,
    ) !== undefined,
    true,
  );
  assert.equal(
    storage.get(
      `devlife.progress.v2:student-b:${encodeURIComponent(courses.DEFAULT_COURSE_ID)}`,
    ) !== undefined,
    true,
  );
});
