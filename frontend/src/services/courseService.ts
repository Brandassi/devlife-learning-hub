import { concepts, knowledgeAreas } from "./generatedData";
import videoManifest from "../generated/videoManifest.json";
import { videoAssetUrl } from "../utils/videoAssetUrl";
import { calculatePercentage, getProgressSnapshot, setProgressCourseId } from "./progressService";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import type { Course, CourseModuleItem, CourseVideoLesson, CreateCourseInput } from "../types/Course";

export type { CourseModuleItem, CourseVideoLesson, CreateCourseInput } from "../types/Course";
export { DEFAULT_COURSE_ID } from "./courseIdentity";

export const ACTIVE_COURSE_STORAGE_KEY = "devlife.active_course.v1";
export const USER_ENROLLMENTS_STORAGE_KEY = "devlife.user_enrollments.v1";
export const CUSTOM_COURSES_STORAGE_KEY = "devlife.custom_courses.v1";

const CORPORATE_CATALOG: readonly Course[] = [
  {
    id: "java-se-completo",
    slug: "java-se-completo",
    title: "Java & Arquitetura Backend",
    category: "Backend",
    description:
      "Formação completa em Java SE, Orientação a Objetos, Coleções, Exceções, Threads, JDBC e fundamentos de arquitetura backend.",
    icon: "coffee",
    modulesCount: knowledgeAreas.length || 9,
    lessonsCount: concepts.length || 116,
    isDefault: true,
    status: "PUBLISHED",
    learningPathStatus: "AVAILABLE",
  },
  {
    id: "react-typescript-core",
    slug: "react-typescript-core",
    title: "React & Engenharia de Front-end",
    category: "Frontend",
    description:
      "A trilha está sendo preparada. O conteúdo de React e TypeScript ainda não está disponível na plataforma.",
    icon: "layout",
    modulesCount: 0,
    lessonsCount: 0,
    isDefault: false,
    status: "PUBLISHED",
    learningPathStatus: "COMING_SOON",
  },
  {
    id: "cloud-devops-retail",
    slug: "cloud-devops-retail",
    title: "Cloud & DevOps para Retail Tech",
    category: "DevOps",
    description:
      "A trilha está sendo preparada. O conteúdo de Cloud e DevOps ainda não está disponível na plataforma.",
    icon: "cloud",
    modulesCount: 0,
    lessonsCount: 0,
    isDefault: false,
    status: "PUBLISHED",
    learningPathStatus: "COMING_SOON",
  },
];

const listeners = new Set<() => void>();

export function slugifyCourseTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function hasUsefulCourseDescription(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }

  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const placeholder = normalized.replace(/[.!?…]+$/g, "").trim();

  return (
    placeholder !== "" &&
    ![
      "descricao",
      "descricao do curso",
      "description",
      "course description",
      "sem descricao",
      "tbd",
      "n/a",
      "nao informado",
    ].includes(placeholder)
  );
}

export function isLearningPathAvailable(
  course: Course | undefined,
): course is Course & { learningPathStatus: "AVAILABLE" } {
  return course?.id === DEFAULT_COURSE_ID && course.learningPathStatus === "AVAILABLE";
}

function readCustomCoursesFromStorage(): Course[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(CUSTOM_COURSES_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is Course =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as Course).id === "string" &&
          typeof (item as Course).title === "string",
      );
    }
  } catch {
    // Ignore storage read errors.
  }

  return [];
}

function getAllCatalogCourses(): Course[] {
  const custom = readCustomCoursesFromStorage();
  const seen = new Set(CORPORATE_CATALOG.map((course) => course.id));
  const merged = [...CORPORATE_CATALOG];

  for (const course of custom) {
    if (!seen.has(course.id)) {
      seen.add(course.id);
      merged.push(course);
    }
  }

  return merged;
}

function readActiveCourseIdFromStorage(): string {
  if (typeof window === "undefined") {
    return DEFAULT_COURSE_ID;
  }

  try {
    const stored = window.localStorage.getItem(ACTIVE_COURSE_STORAGE_KEY)?.trim();
    const all = getAllCatalogCourses();
    if (stored) {
      const activeCourse = all.find((course) => course.id === stored || course.slug === stored);
      if (isLearningPathAvailable(activeCourse)) return activeCourse.id;
    }
  } catch {
    // Ignore storage access errors and fall back to the default canonical course.
  }

  return DEFAULT_COURSE_ID;
}

function withDynamicProgress(course: Course): Course {
  if (!isLearningPathAvailable(course)) {
    return { ...course, modulesCount: 0, lessonsCount: 0, progress: 0 };
  }

  if (course.id === DEFAULT_COURSE_ID || course.isDefault) {
    const snapshot = getProgressSnapshot();
    const total = concepts.length || course.lessonsCount;
    const progress = calculatePercentage(snapshot.completedIds.size, total);
    return {
      ...course,
      modulesCount: knowledgeAreas.length || course.modulesCount,
      lessonsCount: total,
      progress,
    };
  }

  return { ...course, progress: course.progress ?? 0 };
}

export function getCourses(): Course[] {
  return getAllCatalogCourses().map(withDynamicProgress);
}

export function getCourseById(id: string): Course | undefined {
  const found = getAllCatalogCourses().find((course) => course.id === id || course.slug === id);
  return found ? withDynamicProgress(found) : undefined;
}

export function createCourse(data: CreateCourseInput): Course {
  const title = data.title.trim();
  const category = data.category.trim() || "Backend";
  const description = data.description.trim();
  const baseSlug = slugifyCourseTitle(data.slug?.trim() || title) || `trilha-${Date.now()}`;
  const existing = getAllCatalogCourses();
  let slug = baseSlug;
  let counter = 2;

  while (existing.some((course) => course.id === slug || course.slug === slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const lessons = data.lessons ?? [];
  const modules: CourseModuleItem[] =
    data.modules && data.modules.length > 0
      ? data.modules
      : lessons.length > 0
        ? Array.from({ length: Math.max(1, Math.ceil(lessons.length / 6)) }, (_, mIdx) => {
            const chunk = lessons.slice(mIdx * 6, (mIdx + 1) * 6);
            return {
              id: `${slug}-modulo-${mIdx + 1}`,
              title: `Módulo ${mIdx + 1} · ${title}`,
              order: mIdx + 1,
              lessonIds: chunk.map((item) => item.id),
            };
          })
        : [];

  const created: Course = {
    id: slug,
    slug,
    title,
    category,
    description,
    level: data.level ?? "Intermediário",
    modulesCount: data.modulesCount ?? (modules.length > 0 ? modules.length : 4),
    lessonsCount: data.lessonsCount ?? (lessons.length > 0 ? lessons.length : 24),
    isDefault: false,
    status: "PUBLISHED",
    learningPathStatus: "COMING_SOON",
    progress: 0,
    videoSource: data.videoSource,
    youtubePlaylistUrl: data.youtubePlaylistUrl,
    youtubePlaylistId: data.youtubePlaylistId,
    authorName: data.authorName,
    thumbnailUrl: data.thumbnailUrl,
    modules: modules.length > 0 ? modules : undefined,
    lessons: lessons.length > 0 ? lessons : undefined,
  };

  if (typeof window !== "undefined") {
    try {
      const currentCustom = readCustomCoursesFromStorage();
      window.localStorage.setItem(
        CUSTOM_COURSES_STORAGE_KEY,
        JSON.stringify([...currentCustom, created]),
      );
    } catch {
      // Ignore storage write errors.
    }
  }

  listeners.forEach((listener) => listener());
  return withDynamicProgress(created);
}

export interface LocalVideoAsset {
  conceptId: string;
  file: string;
  defaultTitle: string;
  url: string;
}

export function getLocalVideoAssets(): LocalVideoAsset[] {
  const conceptTitles = new Map(concepts.map((concept) => [concept.id, concept.title]));
  const manifestRecord = videoManifest as Record<string, { file: string }>;

  return Object.entries(manifestRecord).map(([conceptId, entry]) => ({
    conceptId,
    file: entry.file,
    defaultTitle:
      conceptTitles.get(conceptId) ??
      conceptId
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
    url: videoAssetUrl(entry.file),
  }));
}

export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    const listParam = url.searchParams.get("list");
    if (listParam && /^[A-Za-z0-9_-]{6,}$/.test(listParam)) {
      return listParam;
    }
  } catch {
    // Fallback to regex / raw ID matching below.
  }

  const match = /[?&]list=([A-Za-z0-9_-]{6,})/.exec(trimmed);
  if (match) {
    return match[1];
  }

  if (/^(PL|UU|LL|FL|OL|RD)[A-Za-z0-9_-]{4,}$/.test(trimmed) || /^[A-Za-z0-9_-]{12,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function generatePlaylistLessons(
  playlistInput: string,
  courseTitle: string,
  count = 8,
): { playlistId: string; lessons: CourseVideoLesson[] } | null {
  const playlistId = extractYouTubePlaylistId(playlistInput);
  if (!playlistId) {
    return null;
  }

  const baseTitle = courseTitle.trim() || "Trilha Técnica";
  const safeCount = Math.max(1, Math.min(50, count));
  const lessons: CourseVideoLesson[] = Array.from({ length: safeCount }, (_, index) => {
    const order = index + 1;
    return {
      id: `${playlistId}-aula-${order}`,
      order,
      title: `Aula ${String(order).padStart(2, "0")} · ${baseTitle}`,
      source: "youtube-playlist",
      playlistId,
      videoUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(playlistId)}&index=${order}`,
    };
  });

  return { playlistId, lessons };
}

export interface YouTubeOEmbedMetadata {
  title: string;
  authorName: string;
  thumbnailUrl?: string;
  playlistId?: string;
}

export async function fetchYouTubeOEmbed(inputUrl: string): Promise<YouTubeOEmbedMetadata | null> {
  const trimmed = inputUrl.trim();
  if (!trimmed) {
    return null;
  }

  const playlistId = extractYouTubePlaylistId(trimmed) ?? undefined;
  const targetUrl =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : playlistId
        ? `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`
        : `https://${trimmed}`;

  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`;
    const response = await fetch(endpoint);
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as {
      title?: unknown;
      author_name?: unknown;
      thumbnail_url?: unknown;
    };

    if (typeof body.title !== "string" || !body.title.trim()) {
      return null;
    }

    return {
      title: body.title.trim(),
      authorName: typeof body.author_name === "string" ? body.author_name.trim() : "YouTube",
      thumbnailUrl: typeof body.thumbnail_url === "string" ? body.thumbnail_url : undefined,
      playlistId,
    };
  } catch {
    return null;
  }
}

export function findCourseLessonVideo(conceptId: string): CourseVideoLesson | null {
  const active = getActiveCourse();
  if (active.lessons && active.lessons.length > 0) {
    const byId = active.lessons.find((lesson) => lesson.id === conceptId);
    if (byId) {
      return byId;
    }
    const conceptIdx = concepts.findIndex((c) => c.id === conceptId);
    if (conceptIdx >= 0 && conceptIdx < active.lessons.length) {
      return active.lessons[conceptIdx];
    }
  }

  for (const course of getAllCatalogCourses()) {
    const found = course.lessons?.find((lesson) => lesson.id === conceptId);
    if (found) {
      return found;
    }
  }

  return null;
}

export function getActiveCourse(): Course {
  const activeId = readActiveCourseIdFromStorage();
  return getCourseById(activeId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);
}

export function getActiveCourseId(): string {
  return readActiveCourseIdFromStorage();
}

export function setActiveCourse(courseId: string): Course | null {
  const target = getCourseById(courseId);
  if (!isLearningPathAvailable(target)) return null;

  setProgressCourseId(target.id);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVE_COURSE_STORAGE_KEY, target.id);
    } catch {
      // Ignore storage quota / security errors.
    }
  }

  listeners.forEach((listener) => listener());
  return target;
}

export function subscribeActiveCourse(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function handleCourseStorage(event: StorageEvent): void {
  if (
    event.key !== ACTIVE_COURSE_STORAGE_KEY &&
    event.key !== USER_ENROLLMENTS_STORAGE_KEY &&
    event.key !== null
  ) {
    return;
  }

  if (event.key === ACTIVE_COURSE_STORAGE_KEY || event.key === null) {
    setProgressCourseId(readActiveCourseIdFromStorage());
  }

  listeners.forEach((listener) => listener());
}

function readUserEnrollmentsMap(): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(USER_ENROLLMENTS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore storage read errors.
  }

  return {};
}

export function getUserCourseId(userId: string, fallbackCourseId?: string): string {
  const map = readUserEnrollmentsMap();
  const candidate = map[userId] ?? fallbackCourseId ?? DEFAULT_COURSE_ID;
  const course = getCourseById(candidate);
  return isLearningPathAvailable(course) ? course.id : DEFAULT_COURSE_ID;
}

export function getUserCourse(userId: string, fallbackCourseId?: string): Course {
  const courseId = getUserCourseId(userId, fallbackCourseId);
  return getCourseById(courseId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);
}

export function setUserCourse(userId: string, courseId: string): Course | null {
  const target = getCourseById(courseId);
  if (!isLearningPathAvailable(target)) return null;

  if (typeof window !== "undefined") {
    try {
      const current = readUserEnrollmentsMap();
      window.localStorage.setItem(
        USER_ENROLLMENTS_STORAGE_KEY,
        JSON.stringify({ ...current, [userId]: target.id }),
      );
    } catch {
      // Ignore storage write errors.
    }
  }

  listeners.forEach((listener) => listener());
  return target;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", handleCourseStorage);
}

setProgressCourseId(readActiveCourseIdFromStorage());
