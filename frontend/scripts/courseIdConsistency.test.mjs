import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "hybrid";
process.env.VITE_STORAGE_API_URL = "http://course-id-test.invalid";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  addEventListener() {},
  removeEventListener() {},
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  visibilityState: "visible",
};
globalThis.fetch = async () => ({
  ok: false,
  status: 401,
  json: async () => ({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }),
});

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
const courses = await vite.ssrLoadModule("/src/services/courseService.ts");
const { concepts, courses: generatedCourses } = await vite.ssrLoadModule(
  "/src/services/generatedData.ts",
);
const knowledge = await vite.ssrLoadModule("/src/services/knowledgeService.ts");
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const analytics = await vite.ssrLoadModule("/src/services/analyticsService.ts");
const corporateAnalytics = await vite.ssrLoadModule(
  "/src/services/corporateAnalyticsService.ts",
);
const coachService = await vite.ssrLoadModule(
  "/src/services/learningCoachService.ts",
);
const journeyService = await vite.ssrLoadModule("/src/services/journeyService.ts");
const search = await vite.ssrLoadModule("/src/services/searchService.ts");

test.after(() => vite.close());

test("React and Cloud are marked coming soon and cannot become the active Java path", () => {
  const catalog = courses.getCourses();
  const java = catalog.find((course) => course.id === "java-se-completo");
  const react = catalog.find((course) => course.id === "react-typescript-core");
  const cloud = catalog.find((course) => course.id === "cloud-devops-retail");

  assert.equal(java?.learningPathStatus, "AVAILABLE");
  assert.equal(java?.id, courses.DEFAULT_COURSE_ID);
  assert.equal(java?.lessonsCount, concepts.length);
  assert.equal(react?.learningPathStatus, "COMING_SOON");
  assert.equal(react?.lessonsCount, 0);
  assert.equal(react?.modulesCount, 0);
  assert.equal(cloud?.learningPathStatus, "COMING_SOON");
  assert.equal(cloud?.lessonsCount, 0);
  assert.equal(cloud?.modulesCount, 0);
  assert.equal(generatedCourses[0]?.id, courses.DEFAULT_COURSE_ID);

  storage.set(courses.ACTIVE_COURSE_STORAGE_KEY, react.id);
  assert.equal(courses.getActiveCourseId(), courses.DEFAULT_COURSE_ID);
  assert.equal(courses.getActiveCourse().id, courses.DEFAULT_COURSE_ID);
  assert.equal(courses.setActiveCourse(react.id), null);
  assert.equal(courses.setActiveCourse(cloud.id), null);
  assert.equal(courses.getUserCourseId("learner-1", cloud.id), courses.DEFAULT_COURSE_ID);
  assert.equal(courses.setUserCourse("learner-1", react.id), null);
  assert.equal(courses.setActiveCourse(courses.DEFAULT_COURSE_ID)?.id, courses.DEFAULT_COURSE_ID);
});

test("knowledge, lesson routes, search, Coach, and metrics share the active course ID", async () => {
  const courseId = courses.getActiveCourseId();
  const knowledgeSnapshot = knowledge.getKnowledgeSnapshot(courseId);
  const progressSnapshot = progress.getProgressSnapshot();
  const dashboard = analytics.getAnalyticsDashboard(courseId);
  const coach = coachService.getLearningCoach(new Date("2026-12-18T12:00:00Z"), dashboard);
  const journey = journeyService.getJourney(coach);
  const searchResults = await search.searchKnowledge("garbage collector");
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    const corporate = await corporateAnalytics.getCorporateAnalytics(courseId);
    for (const result of [
      knowledgeSnapshot,
      progressSnapshot,
      dashboard,
      coach,
      journey,
      searchResults,
      corporate,
    ]) {
      assert.equal(result.courseId, courseId);
    }
    assert.equal(corporate.totalLessons, knowledgeSnapshot.concepts.length);
    assert.equal(knowledgeSnapshot.concepts.length, concepts.length);
    assert.ok(searchResults.total > 0);
  } finally {
    console.warn = originalWarn;
  }

  const [coursesPage, journeyPage, homePage, conceptPage] = await Promise.all([
    readFile(new URL("../src/pages/Courses/Courses.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Journey/Journey.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/Concept/Concept.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(coursesPage, /useActiveCourse\(\)/);
  assert.match(coursesPage, /isAvailable \? \(/);
  assert.match(coursesPage, /Em breve/);
  assert.match(coursesPage, /course-card__metrics[\s\S]*?isAvailable &&/);
  assert.match(journeyPage, /useAsyncData\(getConcepts, activeCourse\.id\)/);
  assert.match(journeyPage, /SUA TRILHA \{activeCourse\.title\.toUpperCase\(\)\}/);
  assert.match(homePage, /useAsyncData\(getCorporateAnalytics, activeCourse\.id\)/);
  assert.match(homePage, /useAsyncData\(getConcepts, activeCourse\.id\)/);
  assert.match(conceptPage, /getConceptDetail\(conceptId, activeCourse\.id\)/);
});

test("MetroMapPreview tracks the active courseId and Home handles loading/error/retry and feedback rejections safely", async () => {
  const [homePage, metroMap, asyncHook] = await Promise.all([
    readFile(new URL("../src/pages/Home/Home.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/graph/MetroMapPreview.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/hooks/useAsyncData.ts", import.meta.url), "utf8"),
  ]);

  assert.match(asyncHook, /reload:\s*\(\)\s*=>\s*void/);
  assert.match(metroMap, /const resolvedCourseId = courseId \?\? activeCourse\.id/);
  assert.match(metroMap, /useAsyncData\(getConcepts,\s*resolvedCourseId\)/);
  assert.match(metroMap, /useAsyncData\(getKnowledgeAreas,\s*resolvedCourseId\)/);
  assert.match(homePage, /<MetroMapPreview[\s\S]*?courseId=\{activeCourse\.id\}/);
  assert.doesNotMatch(homePage, /return null;/);
  assert.match(homePage, /role="alert"/);
  assert.match(homePage, /Tentar novamente/);
  assert.match(homePage, /getManagerFeedback\(targetUserId\)[\s\S]*?\.catch\(/);

  await assert.rejects(() => knowledge.getConcepts("react-typescript-core"), /not available/i);
  await assert.rejects(() => knowledge.getKnowledgeAreas("non-existent-course"), /not available/i);

  const custom = courses.createCourse({
    title: "Arquitetura Spring Boot",
    category: "Backend",
    description: "Trilha customizada para validar o mapa de estações.",
    modules: [{ id: "mod-spring-1", title: "Fundamentos Spring", order: 1, lessonIds: ["aula-spring-1"] }],
    lessons: [{ id: "aula-spring-1", title: "Inversão de Controle", moduleId: "mod-spring-1", order: 1, videoId: "dQw4w9WgXcQ" }],
  });

  try {
    courses.setActiveCourse(custom.id);
    const [customConcepts, customAreas] = await Promise.all([
      knowledge.getConcepts(custom.id),
      knowledge.getKnowledgeAreas(custom.id),
    ]);
    assert.equal(customConcepts.length, 1);
    assert.equal(customConcepts[0]?.title, "Inversão de Controle");
    assert.equal(customAreas.length, 1);
    assert.equal(customAreas[0]?.title, "Fundamentos Spring");
  } finally {
    courses.setActiveCourse(courses.DEFAULT_COURSE_ID);
    courses.deleteCourse(custom.id);
  }
});
