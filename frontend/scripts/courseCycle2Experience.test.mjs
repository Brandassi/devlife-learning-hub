import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

process.env.VITE_STORAGE_MODE = "local";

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
}

const local = new MemoryStorage();

globalThis.window = {
  localStorage: local,
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  visibilityState: "visible",
};

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vite = await createServer({
  root: frontendRoot,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

const session = await vite.ssrLoadModule("/src/platform/identity/session.ts");
let currentUserId = "student-alpha";
session.setSessionProvider({
  current: () => ({ userId: currentUserId }),
  subscribe: () => () => {},
});

const courses = await vite.ssrLoadModule("/src/services/courseService.ts");
const progress = await vite.ssrLoadModule("/src/services/progressService.ts");
const knowledge = await vite.ssrLoadModule("/src/services/knowledgeService.ts");
const ownership = await vite.ssrLoadModule("/src/platform/ownership/localOwnership.ts");
const { concepts } = await vite.ssrLoadModule("/src/services/generatedData.ts");

test.after(() => vite.close());

test.beforeEach(() => {
  local.map.clear();
  currentUserId = "student-alpha";
  progress.setProgressCourseId(courses.DEFAULT_COURSE_ID);
});

function srgbChannel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = luminance(hexA);
  const l2 = luminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

test("Passo 9.1 — All 3 native courses accept overrides in devlife.course_overrides.v1, isolate per account, and restore via restoreNativeCourse", async () => {
  ownership.bindLocalDataToUser({ id: "student-alpha", role: "STUDENT", createdBy: null }, local);

  const reactMod = { id: "react-mod-1", title: "Fundamentos React", order: 1, lessonIds: [] };
  const reactLesson = {
    id: "react-typescript-core--lesson--dQw4w9WgXcQ",
    order: 1,
    title: "Componentes e Props",
    moduleId: reactMod.id,
    source: "youtube-playlist",
    videoId: "dQw4w9WgXcQ",
    videoUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0",
  };

  const publishedReact = courses.updateCourse("react-typescript-core", {
    title: "React 19 & TypeScript Estrito",
    category: "Frontend",
    level: "Avançado",
    description: "Formação corporativa de React e TS.",
    modules: [reactMod],
    lessons: [reactLesson],
  });

  assert.equal(publishedReact.isCustomized, true);
  assert.equal(publishedReact.status, "PUBLISHED");
  assert.equal(publishedReact.learningPathStatus, "AVAILABLE");
  assert.equal(courses.hasNativeCourseOverride("react-typescript-core"), true);
  assert.equal(courses.isLearningPathAvailable(courses.getCourseById("react-typescript-core")), true);

  const reactConcepts = await knowledge.getConcepts("react-typescript-core");
  assert.equal(reactConcepts.length, 1);
  assert.equal(reactConcepts[0].title, "Componentes e Props");

  const cloudEdited = courses.updateCourse("cloud-devops-retail", {
    title: "Kubernetes & Observabilidade SRE",
    category: "DevOps",
    description: "Pipeline CI/CD e sustentação em nuvem.",
  });
  assert.equal(cloudEdited.title, "Kubernetes & Observabilidade SRE");
  assert.equal(cloudEdited.isCustomized, true);

  const javaSeed = courses.getCourseEditorSeed(courses.getCourseById("java-se-completo"));
  assert.equal(javaSeed.lessons?.length, concepts.length);
  const javaEdited = courses.updateCourse("java-se-completo", {
    title: "Java SE 25 Especialista",
    category: "Backend",
    description: "Trilha Java atualizada.",
  });
  assert.equal(javaEdited.title, "Java SE 25 Especialista");
  assert.equal(javaEdited.lessonsCount, concepts.length);

  // Ownership isolation: switching user stashes devlife.course_overrides.v1
  assert.equal(
    ownership.bindLocalDataToUser({ id: "student-beta", role: "STUDENT", createdBy: null }, local).result,
    "switched",
  );
  assert.equal(local.getItem(courses.COURSE_OVERRIDES_STORAGE_KEY), null);
  assert.equal(courses.getCourseById("react-typescript-core")?.learningPathStatus, "COMING_SOON");

  ownership.bindLocalDataToUser({ id: "student-alpha", role: "STUDENT", createdBy: null }, local);
  assert.equal(courses.getCourseById("react-typescript-core")?.title, "React 19 & TypeScript Estrito");

  assert.ok(courses.setActiveCourse("react-typescript-core"));
  assert.equal(courses.getActiveCourseId(), "react-typescript-core");

  const restoredReact = courses.restoreNativeCourse("react-typescript-core");
  assert.equal(restoredReact.isCustomized, false);
  assert.equal(restoredReact.learningPathStatus, "COMING_SOON");
  assert.equal(courses.getActiveCourseId(), courses.DEFAULT_COURSE_ID);

  // Delete native courses (including the active one when another available course exists) + restoreAllNativeCourses
  const backupCourse = courses.createCourse({
    id: "custom-fallback-course",
    title: "Curso Fallback Ativo",
    category: "Backend",
    description: "Garante fallback ao excluir o curso nativo ativo.",
    modules: [reactMod],
    lessons: [{ ...reactLesson, id: "custom-fallback-course--lesson--dQw4w9WgXcQ" }],
  });
  courses.setActiveCourse(courses.DEFAULT_COURSE_ID);
  courses.deleteCourse(courses.DEFAULT_COURSE_ID);
  courses.deleteCourse("cloud-devops-retail");

  assert.equal(courses.getCatalog().some((c) => c.id === courses.DEFAULT_COURSE_ID), false);
  assert.equal(courses.getCatalog().some((c) => c.id === "cloud-devops-retail"), false);
  assert.equal(courses.getActiveCourseId(), backupCourse.id, "Active course switches to remaining available course");
  assert.equal(courses.hasDeletedNativeCourses(), true);
  assert.deepEqual(
    courses.getDeletedNativeCourses().map((c) => c.id),
    ["java-se-completo", "cloud-devops-retail"],
  );

  const afterRestoreAll = courses.restoreAllNativeCourses();
  assert.equal(courses.hasDeletedNativeCourses(), false);
  assert.equal(afterRestoreAll.some((c) => c.id === "java-se-completo" && !c.isCustomized), true);
  assert.equal(afterRestoreAll.some((c) => c.id === "cloud-devops-retail" && !c.isCustomized), true);
});

test("Passo 9.2 — Inactive courses compute real per-course progress without zeroing or cross-contaminating active snapshot", () => {
  courses.setActiveCourse(courses.DEFAULT_COURSE_ID);
  progress.completeLesson(concepts[0].id);
  progress.completeLesson(concepts[1].id);
  progress.flushProgress();
  const expectedJavaPct = progress.calculatePercentage(2, concepts.length);
  assert.equal(courses.getCourseById(courses.DEFAULT_COURSE_ID)?.progress, expectedJavaPct);

  const customId = "custom-spring-arquitetura";
  const modId = `${customId}--module--1`;
  const customLessons = [1, 2, 3, 4].map((num) => ({
    id: `${customId}--lesson--vid0000000${num}`,
    order: num,
    title: `Aula Spring ${num}`,
    moduleId: modId,
    source: "youtube-playlist",
    videoId: `vid0000000${num}`,
    videoUrl: `https://www.youtube-nocookie.com/embed/vid0000000${num}?playsinline=1&rel=0`,
  }));
  courses.createCourse({
    id: customId,
    title: "Spring Boot Corporativo",
    category: "Backend",
    description: "Microsserviços em produção.",
    modules: [{ id: modId, title: "Core", order: 1, lessonIds: customLessons.map((l) => l.id) }],
    lessons: customLessons,
  });

  courses.setActiveCourse(customId);
  progress.completeLesson(customLessons[0].id);
  progress.completeLesson(customLessons[1].id);
  progress.flushProgress();

  const catalogWhileCustomActive = courses.getCatalog();
  assert.equal(catalogWhileCustomActive.find((c) => c.id === customId)?.progress, 50);
  assert.equal(
    catalogWhileCustomActive.find((c) => c.id === courses.DEFAULT_COURSE_ID)?.progress,
    expectedJavaPct,
  );

  courses.setActiveCourse(courses.DEFAULT_COURSE_ID);
  const catalogWhileJavaActive = courses.getCatalog();
  assert.equal(catalogWhileJavaActive.find((c) => c.id === customId)?.progress, 50);
  assert.equal(
    catalogWhileJavaActive.find((c) => c.id === courses.DEFAULT_COURSE_ID)?.progress,
    expectedJavaPct,
  );
});

test("Passo 9.3 — Storage resilience diagnostics + portable exportCourseToJson / importCourseFromJson schema validation", () => {
  const oldError = console.error;
  console.error = () => {};
  try {
    local.setItem(courses.CUSTOM_COURSES_STORAGE_KEY, "{corrupted-json");
    local.setItem(courses.COURSE_OVERRIDES_STORAGE_KEY, '["not-an-object-map"]');

    const safeCatalog = courses.getCatalog();
    assert.equal(safeCatalog.length, 3);
    const issues = courses.getCourseStorageDiagnostics();
    assert.equal(issues.length, 2);
    courses.clearCorruptedCourseStorage();
    assert.equal(courses.getCourseStorageDiagnostics().length, 0);
  } finally {
    console.error = oldError;
  }

  const sourceCourse = courses.createCourse({
    id: "trilha-mensageria-kafka",
    title: "Mensageria com Apache Kafka",
    category: "Arquitetura",
    level: "Avançado",
    description: "Eventos assíncronos e idempotência.",
    modules: [{ id: "mod-k1", title: "Tópicos e Partições", order: 1, lessonIds: ["les-k1"] }],
    lessons: [
      {
        id: "les-k1",
        order: 1,
        title: "Consumer Groups na prática",
        moduleId: "mod-k1",
        source: "youtube-playlist",
        videoId: "NZDzuve7kho",
        videoUrl: "https://youtu.be/NZDzuve7kho",
      },
    ],
  });

  const exportedJson = courses.exportCourseToJson(sourceCourse);
  const parsedEnvelope = JSON.parse(exportedJson);
  assert.equal(parsedEnvelope.schema, "devlife.course.v1");
  assert.equal("progress" in parsedEnvelope.course, false);

  const importedCopy = courses.importCourseFromJson(exportedJson, { conflictStrategy: "copy" });
  assert.notEqual(importedCopy.id, sourceCourse.id);
  assert.equal(importedCopy.title, "Mensageria com Apache Kafka");

  assert.throws(
    () =>
      courses.importCourseFromJson(
        JSON.stringify({
          schema: "devlife.course.v1",
          version: 1,
          course: {
            title: "Curso Malicioso",
            lessons: [{ id: "x1", title: "Aula XSS", source: "youtube-playlist", videoUrl: "javascript:alert(1)" }],
          },
        }),
      ),
    /URL de mídia inválida ou insegura/,
  );
});

test("Passo 9.4 — 3-step Wizard modal, on-demand module accordions, catalog search/filters, zero window.confirm, WCAG AA active card & >=44px targets", async () => {
  const [coursesSrc, modalSrc, confirmSrc, indexCss, corporateCss] = await Promise.all([
    readFile(path.join(frontendRoot, "src/pages/Courses/Courses.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/courses/CourseCreateModal.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/components/courses/CourseConfirmDialog.tsx"), "utf8"),
    readFile(path.join(frontendRoot, "src/index.css"), "utf8"),
    readFile(path.join(frontendRoot, "src/theme/bahiaCorporate.css"), "utf8"),
  ]);

  // 1. Zero window.confirm in Courses & CourseCreateModal; accessible alertdialog used instead
  assert.doesNotMatch(coursesSrc, /window\.confirm/);
  assert.doesNotMatch(modalSrc, /window\.confirm/);
  assert.match(confirmSrc, /role="alertdialog"/);
  assert.match(coursesSrc, /<CourseConfirmDialog\b/);
  assert.match(modalSrc, /<CourseConfirmDialog\b/);

  // 2. 3-step Wizard with step-indicator, Voltar/Avançar, and collapsible <details> accordions rendering lessons on demand
  assert.match(modalSrc, /className="course-wizard-stepper"/);
  assert.match(modalSrc, /Dados Gerais/);
  assert.match(modalSrc, /Ingestão Automática/);
  assert.match(modalSrc, /Grade de Módulos e Aulas/);
  assert.match(modalSrc, /aria-current=\{isCurrent \? "step" : undefined\}/);
  assert.match(modalSrc, /Voltar/);
  assert.match(modalSrc, /Avançar/);
  assert.match(modalSrc, /<details[\s\S]*?className="course-module-accordion"/);
  assert.match(modalSrc, /\{isOpen && \([\s\S]*?<div className="course-module-accordion__body">/);

  // 3. Real-time aria-invalid + aria-describedby + role="alert" on playlist and lesson fields
  assert.match(modalSrc, /id="course-youtube-playlist"[\s\S]*?aria-invalid=\{effectivePlaylistError \? "true" : undefined\}/);
  assert.match(modalSrc, /id=\{`course-lesson-title-\$\{globalIdx\}`\}[\s\S]*?aria-invalid=\{lessonTitleEmpty \? "true" : undefined\}/);
  assert.match(modalSrc, /id=\{`course-lesson-video-\$\{globalIdx\}`\}[\s\S]*?aria-invalid=\{lessonVideoInvalid \? "true" : undefined\}/);

  // 4. Catalog search, category pills, level filter, universal Editar + Excluir, Exportar/Importar JSON, and Restaurar cursos padrão
  assert.match(coursesSrc, /id="courses-search-input"/);
  assert.match(coursesSrc, /id="courses-level-select"/);
  assert.match(coursesSrc, /aria-label="Filtrar por categoria"/);
  assert.match(coursesSrc, /Importar JSON/);
  assert.match(coursesSrc, /Exportar JSON/);
  assert.match(coursesSrc, /Restaurar original/);
  assert.match(coursesSrc, /className="courses-restore-defaults-btn"[\s\S]*?Restaurar cursos padrão/);
  assert.doesNotMatch(coursesSrc, /isCustom && \([\s\S]*?Excluir/);

  // 5. Standardized thin platform scrollbars across Courses, Wizard, ingestion preview, accordions and textareas (dark + bahia-corporate)
  assert.match(indexCss, /\.courses-page,[\s\S]*?\.course-modal,[\s\S]*?\.course-ingestion__table-wrap,[\s\S]*?\.course-module-accordion__body,[\s\S]*?\.course-modal__textarea\s*\{[\s\S]*?scrollbar-width:\s*thin/);
  assert.match(indexCss, /\.course-modal::-webkit-scrollbar\b/);
  assert.match(indexCss, /\.course-modal::-webkit-scrollbar-track\b[\s\S]*?border-radius:\s*999px/);
  assert.match(indexCss, /\.course-modal::-webkit-scrollbar-thumb\b[\s\S]*?border-radius:\s*999px/);
  assert.match(corporateCss, /html\[data-theme-preview="bahia-corporate"\]\s+\.course-modal::-webkit-scrollbar-thumb/);
  assert.match(corporateCss, /html\[data-theme-preview="bahia-corporate"\]\s+\.course-modal::-webkit-scrollbar-thumb:hover/);

  // 5. WCAG AA active card border (#6CB4FF on #131316 >= 4.5:1), >=12px font floor, >=44px inline targets, reduced motion
  assert.match(indexCss, /\.course-card--active,\s*\.course-card--active:hover\s*\{[\s\S]*?border-color:\s*#6CB4FF/);
  assert.ok(
    contrastRatio("#6CB4FF", "#131316") >= 4.5,
    `Expected dark active card border contrast >= 4.5:1, got ${contrastRatio("#6CB4FF", "#131316")}`,
  );
  assert.ok(
    contrastRatio("#0038D1", "#FFFFFF") >= 4.5,
    "Expected bahia-corporate active card border contrast >= 4.5:1",
  );
  assert.match(corporateCss, /html\[data-theme-preview="bahia-corporate"\]\s+\.course-card--active/);
  assert.match(indexCss, /\.course-card__category\s*\{[^}]*font-size:\s*var\(--text-xs\)/s);
  assert.match(indexCss, /\.course-ingestion__code\s*\{[^}]*font-size:\s*var\(--text-xs\)/s);
  assert.match(indexCss, /\.course-ingestion__inline-input,\s*\.course-ingestion__inline-select\s*\{[^}]*min-height:\s*var\(--touch-target-min\)/s);
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.course-wizard-panel,[\s\S]*?\.course-module-accordion__body/);
});
