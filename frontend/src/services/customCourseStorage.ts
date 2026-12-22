import type { Course, CourseModuleItem, CourseVideoLesson, VideoIngestionSource } from "../types/Course";

export const CUSTOM_COURSES_STORAGE_KEY = "devlife.custom_courses.v1";

function normalizeStoredCourse(value: unknown): Course | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Partial<Course>;
  if (typeof raw.id !== "string" || !raw.id || typeof raw.title !== "string" || !raw.title.trim()) return null;
  const rawModules = Array.isArray(raw.modules) ? raw.modules : [];
  const modules = rawModules.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return [];
    const module = entry as Partial<CourseModuleItem>;
    if (typeof module.id !== "string" || typeof module.title !== "string") return [];
    return [{
      id: module.id,
      title: module.title,
      order: typeof module.order === "number" && Number.isFinite(module.order) ? module.order : index + 1,
      lessonIds: Array.isArray(module.lessonIds)
        ? module.lessonIds.filter((id): id is string => typeof id === "string")
        : [],
      ...(typeof module.description === "string" ? { description: module.description } : {}),
    }];
  });
  const rawLessons = Array.isArray(raw.lessons) ? raw.lessons : [];
  const lessons = rawLessons.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return [];
    const lesson = entry as Partial<CourseVideoLesson>;
    if (typeof lesson.id !== "string" || typeof lesson.title !== "string") return [];
    const source: VideoIngestionSource = lesson.source === "local-mp4" ? "local-mp4" : "youtube-playlist";
    return [{
      ...lesson,
      id: lesson.id,
      title: lesson.title,
      order: typeof lesson.order === "number" && Number.isFinite(lesson.order) ? lesson.order : index + 1,
      source,
      videoUrl: typeof lesson.videoUrl === "string" ? lesson.videoUrl : "",
      ...(typeof lesson.videoId === "string" ? { videoId: lesson.videoId } : {}),
      ...(typeof lesson.description === "string" ? { description: lesson.description } : {}),
    }];
  });
  let normalizedModules = modules;
  if (normalizedModules.length === 0 && lessons.length > 0) {
    normalizedModules = [{
      id: `${raw.id}--module--1`,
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
  return {
    ...raw,
    id: raw.id,
    slug: typeof raw.slug === "string" ? raw.slug : raw.id,
    title: raw.title.trim(),
    category: typeof raw.category === "string" ? raw.category : "Backend",
    description: typeof raw.description === "string" ? raw.description : "",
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
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Formato de cursos inválido.");
    const courses = parsed.map(normalizeStoredCourse);
    if (courses.some((course) => course === null)) throw new Error("Há cursos com dados inválidos.");
    return courses.filter((course): course is Course => course !== null);
  } catch (error) {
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
}

export function getStoredCustomCourse(courseId: string, storage?: Storage): Course | undefined {
  return readCustomCourses(storage).find((course) => course.id === courseId);
}

export function getStoredCustomLessonIds(courseId: string, storage?: Storage): string[] {
  const course = getStoredCustomCourse(courseId, storage);
  return [...(course?.lessons ?? [])]
    .sort((left, right) => left.order - right.order)
    .map((lesson) => lesson.id);
}

export function isCustomCourseProgressId(courseId: string, lessonId: string): boolean {
  return lessonId.startsWith(`${courseId}--lesson--`);
}
