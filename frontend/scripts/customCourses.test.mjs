import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "hybrid";
process.env.VITE_STORAGE_API_URL = "http://custom-course-test.invalid";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
  confirm: () => true,
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  visibilityState: "visible",
};
globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const session = await vite.ssrLoadModule("/src/platform/identity/session.ts");
session.setSessionProvider({
  current: () => ({ userId: "learner-custom-course-test" }),
  subscribe: () => () => {},
});
const courses = await vite.ssrLoadModule("/src/services/courseService.ts");
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const knowledge = await vite.ssrLoadModule("/src/services/knowledgeService.ts");
const video = await vite.ssrLoadModule("/src/services/videoService.ts");
test.after(() => vite.close());

const lesson = (id, order, title, videoId, moduleId) => ({
  id,
  order,
  title,
  moduleId,
  source: "youtube-playlist",
  videoId,
  playlistId: "PLabcde12345",
  videoUrl: `https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1&rel=0`,
});

test("creating a course never overwrites an unreadable saved catalogue", () => {
  const key = courses.CUSTOM_COURSES_STORAGE_KEY;
  for (const raw of ["{broken", '{"unexpected":true}', '[{"id":"missing-title"}]']) {
    storage.set(key, raw);
    const oldError = console.error;
    console.error = () => {};
    try {
      assert.throws(() => courses.createCourse({ title: "Novo", category: "Backend", description: "" }), /Nenhum curso foi alterado/);
      assert.equal(storage.get(key), raw);
    } finally {
      console.error = oldError;
      storage.delete(key);
    }
  }
});

test("custom course CRUD preserves stable lesson progress/order and plays the exact YouTube video", async () => {
  const courseId = "custom-test-course-37";
  const moduleA = { id: `${courseId}--module--a`, title: "Fundamentos", order: 1, lessonIds: [] };
  const moduleB = { id: `${courseId}--module--b`, title: "Prática", order: 2, lessonIds: [] };
  const lessonA = lesson(`${courseId}--lesson--abcdefghijk`, 1, "Aula original", "abcdefghijk", moduleA.id);
  const lessonB = lesson(`${courseId}--lesson--lmnopqrstuv`, 2, "Aula seguinte", "lmnopqrstuv", moduleB.id);

  const created = courses.createCourse({
    id: courseId,
    title: "Curso customizado",
    category: "Backend",
    level: "Iniciante",
    description: "Descrição do curso customizado.",
    modules: [moduleA, moduleB],
    lessons: [lessonA, lessonB],
    videoSource: "youtube-playlist",
    youtubePlaylistUrl: "https://www.youtube.com/playlist?list=PLabcde12345",
  });

  assert.equal(created.id, courseId);
  assert.equal(created.lessonsCount, 2);
  assert.equal(created.modulesCount, 2);
  assert.equal(courses.isLearningPathAvailable(courses.getCourseById(courseId)), true);
  assert.equal(courses.getUserCourseIfAvailable("student-custom", courseId)?.id, courseId);
  assert.ok(courses.setActiveCourse(courseId));

  const concepts = await knowledge.getConcepts(courseId);
  const areas = await knowledge.getKnowledgeAreas(courseId);
  assert.deepEqual(concepts.map(({ id }) => id), [lessonA.id, lessonB.id]);
  assert.deepEqual(areas.map(({ title }) => title), ["Fundamentos", "Prática"]);
  assert.deepEqual(video.pickLessonVideo({
    custom: lessonA.videoUrl,
    youtubeId: null,
    fileUrl: null,
    embed: false,
  }), { kind: "youtube", videoId: "abcdefghijk" });

  progress.completeLesson(lessonA.id);
  assert.equal(progress.getVideoProgress(lessonA.id)?.status, "COMPLETED");

  courses.updateCourse(courseId, {
    id: courseId,
    title: "Curso customizado renomeado",
    category: "Arquitetura",
    level: "Intermediário",
    description: "Metadados revisados.",
    modules: [
      { ...moduleB, title: "Prática revisada", order: 1, lessonIds: [lessonB.id] },
      { ...moduleA, title: "Fundamentos revisados", order: 2, lessonIds: [lessonA.id] },
    ],
    lessons: [
      { ...lessonB, order: 1 },
      { ...lessonA, order: 2, title: "Aula renomeada" },
    ],
    videoSource: "youtube-playlist",
    youtubePlaylistUrl: "https://www.youtube.com/playlist?list=PLabcde12345",
  });
  const updatedLessons = await knowledge.getConcepts(courseId);
  assert.deepEqual(updatedLessons.map(({ id }) => id), [lessonB.id, lessonA.id]);
  assert.equal(updatedLessons[1].title, "Aula renomeada");
  assert.equal(progress.getVideoProgress(lessonA.id)?.status, "COMPLETED");
  progress.completeLesson(lessonB.id);
  const replacementVideo = "zyxwvutsrqp";
  courses.updateCourse(courseId, {
    title: "Curso customizado renomeado",
    category: "Arquitetura",
    level: "Intermediário",
    description: "Metadados revisados.",
    modules: [
      { ...moduleB, title: "Prática revisada", order: 1, lessonIds: [lessonB.id] },
      { ...moduleA, title: "Fundamentos revisados", order: 2, lessonIds: [lessonA.id] },
    ],
    lessons: [
      {
        ...lessonB,
        order: 1,
        videoId: replacementVideo,
        videoUrl: `https://www.youtube-nocookie.com/embed/${replacementVideo}?playsinline=1&rel=0`,
      },
      { ...lessonA, order: 2 },
    ],
  });
  const afterVideoReplacement = await knowledge.getConcepts(courseId);
  const newLessonB = afterVideoReplacement[0];
  assert.notEqual(newLessonB.id, lessonB.id, "changing a video creates a new progress identity");
  assert.equal(newLessonB.status, "NOT_STARTED", "the previous completion is not reused");
  assert.equal(progress.getVideoProgress(lessonB.id)?.status, "COMPLETED", "old progress remains archived");
  const currentLessonB = { ...lessonB, id: newLessonB.id, videoId: replacementVideo, videoUrl: `https://www.youtube-nocookie.com/embed/${replacementVideo}?playsinline=1&rel=0` };

  const lessonC = lesson(`${courseId}--lesson--12345678901`, 3, "Nova aula", "12345678901", moduleA.id);
  courses.updateCourse(courseId, {
    title: "Curso customizado renomeado",
    category: "Arquitetura",
    level: "Intermediário",
    description: "Metadados revisados.",
    modules: [
      { ...moduleB, title: "Prática revisada", order: 1, lessonIds: [currentLessonB.id] },
      { ...moduleA, title: "Fundamentos revisados", order: 2, lessonIds: [lessonA.id, lessonC.id] },
    ],
    lessons: [{ ...currentLessonB, order: 1 }, { ...lessonA, order: 2 }, lessonC],
  });
  assert.equal(courses.getCourseById(courseId)?.lessonsCount, 3);
  assert.equal(courses.getCourseById(courseId)?.modulesCount, 2);

  // A retired lesson is no longer active, but its local record remains archived.
  courses.updateCourse(courseId, {
    title: "Curso customizado renomeado",
    category: "Arquitetura",
    level: "Intermediário",
    description: "Metadados revisados.",
    modules: [{ ...moduleB, order: 1, lessonIds: [currentLessonB.id] }],
    lessons: [{ ...currentLessonB, order: 1 }],
  });
  assert.deepEqual((await knowledge.getConcepts(courseId)).map(({ id }) => id), [currentLessonB.id]);
  assert.equal(progress.getVideoProgress(lessonA.id)?.status, "COMPLETED");
});

test("native courses support overrides, soft-deletion with active-course fallback, and factory restore", () => {
  const updatedJava = courses.updateCourse("java-se-completo", {
    title: "Java SE Corporativo Custom",
    category: "Backend",
    description: "Trilha Java personalizada.",
  });
  assert.equal(updatedJava.title, "Java SE Corporativo Custom");
  assert.equal(updatedJava.isCustomized, true);
  assert.ok(storage.get(courses.COURSE_OVERRIDES_STORAGE_KEY));

  // Deleting the active native Java course switches activeCourseId to custom-test-course-37 (the remaining available course)
  courses.setActiveCourse("java-se-completo");
  assert.equal(courses.getActiveCourseId(), "java-se-completo");
  courses.deleteCourse("java-se-completo");
  assert.equal(courses.getCourseById("java-se-completo"), undefined);
  assert.equal(courses.hasDeletedNativeCourses(), true);
  assert.equal(courses.getDeletedNativeCourses().length, 1);
  assert.equal(courses.getActiveCourseId(), "custom-test-course-37");

  const restoredJava = courses.restoreNativeCourse("java-se-completo");
  assert.equal(restoredJava.title, "Java & Arquitetura Backend");
  assert.equal(restoredJava.isCustomized, false);
  assert.equal(courses.hasDeletedNativeCourses(), false);

  courses.deleteCourse("custom-test-course-37");
  assert.equal(courses.getCourseById("custom-test-course-37"), undefined);
  assert.equal(courses.getActiveCourseId(), courses.DEFAULT_COURSE_ID);
  assert.equal(
    [...storage.keys()].some((key) => key.startsWith("devlife.progress.v2:") && key.includes("custom-test-course-37")),
    true,
    "deleting a course does not erase its historical progress record",
  );
});

test("replacing a local video file starts a new lesson identity without erasing old progress", async () => {
  const courseId = "custom-local-video-identity-test";
  const moduleId = `${courseId}--module--1`;
  const lessonId = `${courseId}--lesson--local`;
  const originalLesson = {
    id: lessonId,
    order: 1,
    title: "Aula com vídeo local",
    moduleId,
    source: "local-mp4",
    videoUrl: "blob:first-video",
    localFile: "primeiro-video.mp4",
  };

  courses.createCourse({
    id: courseId,
    title: "Curso de vídeo local",
    category: "Backend",
    description: "Teste da identidade de progresso para vídeos locais.",
    modules: [{ id: moduleId, title: "Módulo 1", order: 1, lessonIds: [lessonId] }],
    lessons: [originalLesson],
    videoSource: "local-mp4",
  });
  courses.setActiveCourse(courseId);
  progress.completeLesson(lessonId);
  assert.equal(progress.getVideoProgress(lessonId)?.status, "COMPLETED");

  courses.updateCourse(courseId, {
    title: "Curso de vídeo local",
    category: "Backend",
    description: "Teste da identidade de progresso para vídeos locais.",
    modules: [{ id: moduleId, title: "Módulo 1", order: 1, lessonIds: [lessonId] }],
    lessons: [{ ...originalLesson, videoUrl: "blob:replacement-video", localFile: "segundo-video.mp4" }],
    videoSource: "local-mp4",
  });

  const updatedLesson = (await knowledge.getConcepts(courseId))[0];
  assert.notEqual(updatedLesson.id, lessonId);
  assert.equal(updatedLesson.status, "NOT_STARTED");
  assert.equal(progress.getVideoProgress(lessonId)?.status, "COMPLETED");
  courses.deleteCourse(courseId);
  assert.equal(courses.getUserCourseIfAvailable("student-custom", courseId), null);
});
