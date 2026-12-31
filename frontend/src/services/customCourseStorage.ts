import type {
  Course,
  CourseLevel,
  CourseModuleItem,
  CourseStorageIssue,
  CourseVideoLesson,
  VideoIngestionSource,
} from "../types/Course";

export const CUSTOM_COURSES_STORAGE_KEY = "devlife.custom_courses.v1";
export const COURSE_OVERRIDES_STORAGE_KEY = "devlife.course_overrides.v1";

const VALID_LEVELS = new Set<CourseLevel>(["Iniciante", "Intermediário", "Avançado"]);
const storageIssues = new Map<string, CourseStorageIssue>();

function recordStorageIssue(key: string, message: string): void {
  storageIssues.set(key, {
    key,
    message,
    detectedAt: new Date().toISOString(),
  });
}

function clearStorageIssue(key: string): void {
  storageIssues.delete(key);
}

export function getCourseStorageDiagnostics(): CourseStorageIssue[] {
  return [...storageIssues.values()];
}

export function clearCorruptedCourseStorage(
  targetKey?: typeof CUSTOM_COURSES_STORAGE_KEY | typeof COURSE_OVERRIDES_STORAGE_KEY,
  storage?: Storage,
): void {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  const keys = targetKey
    ? [targetKey]
    : [CUSTOM_COURSES_STORAGE_KEY, COURSE_OVERRIDES_STORAGE_KEY];
  for (const key of keys) {
    try {
      target?.removeItem(key);
    } catch {
      // Ignore unavailable storage.
    }
    clearStorageIssue(key);
  }
}

export function normalizeStoredCourse(value: unknown, allowEmptyStructure = false): Course | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Partial<Course>;
  if (typeof raw.id !== "string" || !raw.id.trim()) {
    return null;
  }
  const id = raw.id.trim();
  const isDeletedFlag = raw.deleted === true;
  if (!isDeletedFlag && (typeof raw.title !== "string" || !raw.title.trim())) {
    return null;
  }
  const safeTitle = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : id;
  const hasExplicitLessons = Array.isArray(raw.lessons);
  const hasExplicitModules = Array.isArray(raw.modules);
  const rawModules = hasExplicitModules ? raw.modules! : [];
  const modules = rawModules.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return [];
    const module = entry as Partial<CourseModuleItem>;
    if (typeof module.id !== "string" || !module.id.trim() || typeof module.title !== "string") return [];
    return [{
      id: module.id.trim(),
      title: module.title.trim() || `Módulo ${index + 1}`,
      order: typeof module.order === "number" && Number.isFinite(module.order) ? module.order : index + 1,
      lessonIds: Array.isArray(module.lessonIds)
        ? module.lessonIds.filter((lessonId): lessonId is string => typeof lessonId === "string")
        : [],
      ...(typeof module.description === "string" ? { description: module.description } : {}),
    }];
  });
  const rawLessons = hasExplicitLessons ? raw.lessons! : [];
  const lessons = rawLessons.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return [];
    const lesson = entry as Partial<CourseVideoLesson>;
    if (typeof lesson.id !== "string" || !lesson.id.trim() || typeof lesson.title !== "string") return [];
    const source: VideoIngestionSource = lesson.source === "local-mp4" ? "local-mp4" : "youtube-playlist";
    return [{
      ...lesson,
      id: lesson.id.trim(),
      title: lesson.title.trim() || `Aula ${index + 1}`,
      order: typeof lesson.order === "number" && Number.isFinite(lesson.order) ? lesson.order : index + 1,
      source,
      videoUrl: typeof lesson.videoUrl === "string" ? lesson.videoUrl : "",
      ...(typeof lesson.videoId === "string" ? { videoId: lesson.videoId } : {}),
      ...(typeof lesson.localFile === "string" ? { localFile: lesson.localFile } : {}),
      ...(typeof lesson.description === "string" ? { description: lesson.description } : {}),
    }];
  });

  if (allowEmptyStructure && !hasExplicitModules && !hasExplicitLessons) {
    const level = typeof raw.level === "string" && VALID_LEVELS.has(raw.level as CourseLevel)
      ? (raw.level as CourseLevel)
      : undefined;
    return {
      ...raw,
      id,
      slug: typeof raw.slug === "string" && raw.slug.trim() ? raw.slug.trim() : id,
      title: safeTitle,
      category: typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : "Backend",
      description: typeof raw.description === "string" ? raw.description : "",
      ...(level ? { level } : {}),
      ...(isDeletedFlag ? { deleted: true } : { deleted: undefined }),
      modulesCount: typeof raw.modulesCount === "number" ? raw.modulesCount : 0,
      lessonsCount: typeof raw.lessonsCount === "number" ? raw.lessonsCount : 0,
      modules: undefined,
      lessons: undefined,
    };
  }

  let normalizedModules = modules;
  if (normalizedModules.length === 0 && lessons.length > 0) {
    normalizedModules = [{
      id: `${id}--module--1`,
      title: "Módulo 1",
      order: 1,
      lessonIds: [],
    }];
  }
  const firstModule = normalizedModules[0];
  const normalizedLessons = lessons.map((lesson) => {
    const moduleId = lesson.moduleId && normalizedModules.some((module) => module.id === lesson.moduleId)
      ? lesson.moduleId
      : firstModule?.id;
    return {
      ...lesson,
      ...(moduleId ? { moduleId, moduleTitle: normalizedModules.find((module) => module.id === moduleId)?.title } : {}),
    };
  });
  normalizedModules = normalizedModules.map((module, index) => ({
    ...module,
    order: index + 1,
    lessonIds: normalizedLessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => lesson.id),
  }));
  const level = typeof raw.level === "string" && VALID_LEVELS.has(raw.level as CourseLevel)
    ? (raw.level as CourseLevel)
    : undefined;
  return {
    ...raw,
    id,
    slug: typeof raw.slug === "string" && raw.slug.trim() ? raw.slug.trim() : id,
    title: safeTitle,
    category: typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : "Backend",
    description: typeof raw.description === "string" ? raw.description : "",
    ...(level ? { level } : {}),
    ...(isDeletedFlag ? { deleted: true } : { deleted: undefined }),
    modules: normalizedModules,
    lessons: normalizedLessons,
    modulesCount: normalizedModules.length,
    lessonsCount: normalizedLessons.length,
    isDefault: false,
    status: normalizedLessons.length > 0 ? "PUBLISHED" : "DRAFT",
    learningPathStatus: normalizedLessons.length > 0 ? "AVAILABLE" : "COMING_SOON",
  };
}

export function readCustomCourses(storage?: Storage, strict = false): Course[] {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) return [];

  try {
    const raw = target.getItem(CUSTOM_COURSES_STORAGE_KEY);
    if (raw === null) {
      clearStorageIssue(CUSTOM_COURSES_STORAGE_KEY);
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Formato de cursos inválido.");
    const normalized = parsed.map((item) => normalizeStoredCourse(item, false));
    if (normalized.some((course) => course === null)) {
      if (strict) {
        throw new Error("Há cursos com dados inválidos.");
      }
      recordStorageIssue(
        CUSTOM_COURSES_STORAGE_KEY,
        "Alguns cursos salvos continham entradas inválidas e foram ignorados com segurança.",
      );
      return normalized.filter((course): course is Course => course !== null);
    }
    clearStorageIssue(CUSTOM_COURSES_STORAGE_KEY);
    return normalized.filter((course): course is Course => course !== null);
  } catch (error) {
    recordStorageIssue(
      CUSTOM_COURSES_STORAGE_KEY,
      "Não foi possível ler os cursos customizados salvos neste navegador (JSON corrompido).",
    );
    if (strict) {
      throw new Error("Não foi possível ler os cursos salvos. Nenhum curso foi alterado.", { cause: error });
    }
    console.error("[devlife] Não foi possível ler os cursos salvos:", error);
    return [];
  }
}

export function writeCustomCourses(courses: Course[], storage?: Storage): void {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) throw new Error("O armazenamento local não está disponível neste ambiente.");

  // Do not swallow quota/security errors: callers need to avoid false success feedback.
  target.setItem(CUSTOM_COURSES_STORAGE_KEY, JSON.stringify(courses));
  clearStorageIssue(CUSTOM_COURSES_STORAGE_KEY);
}

export function readCourseOverrides(
  storage?: Storage,
  strict = false,
): Record<string, Course> {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) return {};

  try {
    const raw = target.getItem(COURSE_OVERRIDES_STORAGE_KEY);
    if (raw === null) {
      clearStorageIssue(COURSE_OVERRIDES_STORAGE_KEY);
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Formato de personalizações de cursos inválido.");
    }
    const entries = Object.entries(parsed as Record<string, unknown>);
    const overrides: Record<string, Course> = {};
    let hadInvalidEntry = false;
    for (const [courseId, entry] of entries) {
      const normalized = normalizeStoredCourse(
        typeof entry === "object" && entry !== null ? { ...(entry as object), id: courseId } : null,
        true,
      );
      if (normalized === null) {
        hadInvalidEntry = true;
        if (strict) {
          throw new Error(`Personalização inválida para o curso "${courseId}".`);
        }
        continue;
      }
      overrides[courseId] = normalized;
    }
    if (hadInvalidEntry) {
      recordStorageIssue(
        COURSE_OVERRIDES_STORAGE_KEY,
        "Algumas personalizações de cursos nativos estavam corrompidas e foram ignoradas.",
      );
    } else {
      clearStorageIssue(COURSE_OVERRIDES_STORAGE_KEY);
    }
    return overrides;
  } catch (error) {
    recordStorageIssue(
      COURSE_OVERRIDES_STORAGE_KEY,
      "Não foi possível ler as personalizações de cursos nativos neste navegador (JSON corrompido).",
    );
    if (strict) {
      throw new Error("Não foi possível ler as personalizações salvas. Nenhum curso foi alterado.", {
        cause: error,
      });
    }
    console.error("[devlife] Não foi possível ler as personalizações de cursos:", error);
    return {};
  }
}

export function writeCourseOverrides(
  overrides: Record<string, Course>,
  storage?: Storage,
): void {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) throw new Error("O armazenamento local não está disponível neste ambiente.");

  if (Object.keys(overrides).length === 0) {
    target.removeItem(COURSE_OVERRIDES_STORAGE_KEY);
  } else {
    target.setItem(COURSE_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  }
  clearStorageIssue(COURSE_OVERRIDES_STORAGE_KEY);
}

export function getStoredCourseOverride(courseId: string, storage?: Storage): Course | undefined {
  return readCourseOverrides(storage)[courseId];
}

export function getStoredCustomCourse(courseId: string, storage?: Storage): Course | undefined {
  return readCustomCourses(storage).find((course) => course.id === courseId);
}

export function getStoredCustomLessonIds(courseId: string, storage?: Storage): string[] {
  const override = getStoredCourseOverride(courseId, storage);
  if (override && Array.isArray(override.lessons)) {
    return [...override.lessons]
      .sort((left, right) => left.order - right.order)
      .map((lesson) => lesson.id);
  }
  const course = getStoredCustomCourse(courseId, storage);
  return [...(course?.lessons ?? [])]
    .sort((left, right) => left.order - right.order)
    .map((lesson) => lesson.id);
}

export function isCustomCourseProgressId(courseId: string, lessonId: string, storage?: Storage): boolean {
  if (lessonId.startsWith(`${courseId}--lesson--`)) {
    return true;
  }
  const override = getStoredCourseOverride(courseId, storage);
  if (override?.lessons?.some((lesson) => lesson.id === lessonId)) {
    return true;
  }
  const custom = getStoredCustomCourse(courseId, storage);
  return Boolean(custom?.lessons?.some((lesson) => lesson.id === lessonId));
}
