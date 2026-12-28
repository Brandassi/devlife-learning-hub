import { concepts, knowledgeAreas } from "./generatedData";
import videoManifest from "../generated/videoManifest.json";
import { videoAssetUrl } from "../utils/videoAssetUrl";
import { filterAvailableLocalVideos } from "./videoService";
import {
  calculatePercentage,
  getProgressSnapshot,
  refreshProgressStructure,
  setProgressCourseId,
} from "./progressService";
import { DEFAULT_COURSE_ID } from "./courseIdentity";
import {
  CUSTOM_COURSES_STORAGE_KEY,
  getStoredCustomCourse,
  readCustomCourses,
  writeCustomCourses,
} from "./customCourseStorage";
import { extractYouTubePlaylistId, extractYouTubeVideoId } from "./youtubePlaylistService";
import type {
  Course,
  CourseModuleItem,
  CourseVideoLesson,
  CreateCourseInput,
  VideoIngestionSource,
} from "../types/Course";

export type { CourseModuleItem, CourseVideoLesson, CreateCourseInput } from "../types/Course";
export { DEFAULT_COURSE_ID } from "./courseIdentity";

export const ACTIVE_COURSE_STORAGE_KEY = "devlife.active_course.v1";
export const USER_ENROLLMENTS_STORAGE_KEY = "devlife.user_enrollments.v1";
export { CUSTOM_COURSES_STORAGE_KEY } from "./customCourseStorage";
export { extractYouTubePlaylistId } from "./youtubePlaylistService";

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
let catalogRevision = 0;

function notifyCatalogChanged(): void {
  catalogRevision += 1;
  listeners.forEach((listener) => listener());
}

export function getActiveCourseRevision(): number {
  return catalogRevision;
}

export function isNativeCourseId(courseId: string): boolean {
  return CORPORATE_CATALOG.some((course) => course.id === courseId);
}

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
  if (!course) return false;
  const native = CORPORATE_CATALOG.find((item) => item.id === course.id);
  if (native) return native.learningPathStatus === "AVAILABLE";

  const stored = getStoredCustomCourse(course.id);
  return Boolean(stored && (stored.lessons?.length ?? 0) > 0);
}

function readCustomCoursesFromStorage(): Course[] {
  return readCustomCourses();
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
    return {
      ...course,
      modulesCount: course.modules?.length ?? 0,
      lessonsCount: course.lessons?.length ?? 0,
      progress: 0,
    };
  }

  if (CORPORATE_CATALOG.some((item) => item.id === course.id)) {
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

  const progress = getProgressSnapshot();
  if (progress.courseId !== course.id) {
    return {
      ...course,
      modulesCount: course.modules?.length ?? 0,
      lessonsCount: course.lessons?.length ?? 0,
      progress: course.progress ?? 0,
    };
  }
  const completed = (course.lessons ?? []).filter((lesson) => progress.completedIds.has(lesson.id)).length;
  return {
    ...course,
    modulesCount: course.modules?.length ?? 0,
    lessonsCount: course.lessons?.length ?? 0,
    progress: calculatePercentage(completed, course.lessons?.length ?? 0),
  };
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
  if (!title) throw new Error("Informe o título do curso.");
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
  const id = data.id?.trim() || slug;
  if (
    CORPORATE_CATALOG.some((course) => course.id === id) ||
    existing.some((course) => course.id === id)
  ) {
    throw new Error("O identificador do curso já está em uso.");
  }

  const lessonInput = data.lessons ?? [];
  const moduleInput = data.modules ?? [];
  const modulesSeed: CourseModuleItem[] =
    moduleInput.length > 0
      ? moduleInput
      : lessonInput.length > 0
        ? [{ id: `${id}--module--1`, title: "Módulo 1", order: 1, lessonIds: [] }]
        : [];
  const modulesByLesson = new Map(
    modulesSeed.flatMap((module) => module.lessonIds.map((lessonId) => [lessonId, module.id] as const)),
  );
  const lessons: CourseVideoLesson[] = lessonInput.map((lesson, index) => {
    const moduleId = lesson.moduleId && modulesSeed.some((module) => module.id === lesson.moduleId)
      ? lesson.moduleId
      : modulesByLesson.get(lesson.id) ?? modulesSeed[0]?.id;
    return {
      ...lesson,
      order: index + 1,
      ...(moduleId ? { moduleId } : {}),
      ...(moduleId
        ? { moduleTitle: modulesSeed.find((module) => module.id === moduleId)?.title }
        : {}),
    };
  });
  const lessonsByModule = new Map<string, string[]>();
  for (const lesson of lessons) {
    if (!lesson.moduleId) continue;
    const moduleLessons = lessonsByModule.get(lesson.moduleId) ?? [];
    moduleLessons.push(lesson.id);
    lessonsByModule.set(lesson.moduleId, moduleLessons);
  }
  const modules: CourseModuleItem[] = modulesSeed.map((module, index) => ({
    ...module,
    order: index + 1,
    title: module.title.trim() || `Módulo ${index + 1}`,
    lessonIds: lessonsByModule.get(module.id) ?? [],
  }));

  const created: Course = {
    id,
    slug,
    title,
    category,
    description,
    level: data.level ?? "Intermediário",
    modulesCount: modules.length,
    lessonsCount: lessons.length,
    isDefault: false,
    status: lessons.length > 0 ? "PUBLISHED" : "DRAFT",
    learningPathStatus: lessons.length > 0 ? "AVAILABLE" : "COMING_SOON",
    progress: 0,
    videoSource: data.videoSource,
    youtubePlaylistUrl: data.youtubePlaylistUrl,
    youtubePlaylistId: data.youtubePlaylistId,
    authorName: data.authorName,
    thumbnailUrl: data.thumbnailUrl,
    modules,
    lessons,
  };

  writeCustomCourses([...readCustomCourses(undefined, true), created]);

  notifyCatalogChanged();
  return withDynamicProgress(created);
}

export function updateCourse(courseId: string, data: CreateCourseInput): Course {
  if (CORPORATE_CATALOG.some((course) => course.id === courseId)) {
    throw new Error("Os cursos nativos do catálogo não podem ser alterados.");
  }
  const courses = readCustomCourses(undefined, true);
  const index = courses.findIndex((course) => course.id === courseId);
  if (index < 0) throw new Error("Curso customizado não encontrado.");

  const previous = courses[index];
  const updated = createCourseRecord(data, previous);
  courses[index] = updated;
  writeCustomCourses(courses);
  refreshProgressStructure();
  notifyCatalogChanged();
  return withDynamicProgress(updated);
}

function createCourseRecord(data: CreateCourseInput, previous: Course): Course {
  const title = data.title.trim();
  if (!title) throw new Error("Informe o título do curso.");
  const moduleSeeds = data.modules ?? previous.modules ?? [];
  const lessonSeeds = data.lessons ?? previous.lessons ?? [];
  const lessonModule = new Map(
    moduleSeeds.flatMap((module) => module.lessonIds.map((lessonId) => [lessonId, module.id] as const)),
  );
  const usedLessonIds = new Set<string>();
  const lessons = lessonSeeds.map((lesson, index) => {
    const moduleId =
      lesson.moduleId && moduleSeeds.some((module) => module.id === lesson.moduleId)
        ? lesson.moduleId
        : lessonModule.get(lesson.id) ?? moduleSeeds[0]?.id;
    const prior = previous.lessons?.find((item) => item.id === lesson.id);
    const previousVideoId = prior?.videoId ?? extractYouTubeVideoId(prior?.videoUrl ?? "");
    const nextVideoId = lesson.videoId ?? extractYouTubeVideoId(lesson.videoUrl);
    const mediaChanged = Boolean(
      prior &&
      (
        prior.source !== lesson.source ||
        previousVideoId !== nextVideoId ||
        prior.localFile !== lesson.localFile
      ),
    );
    let id = lesson.id;
    if (mediaChanged) {
      const base = `${previous.id}--lesson--${nextVideoId ?? `manual-${Date.now()}-${index + 1}`}`;
      id = base;
      let suffix = 2;
      while (usedLessonIds.has(id) || previous.lessons?.some((item) => item.id === id)) {
        id = `${base}--${suffix++}`;
      }
    } else if (usedLessonIds.has(id)) {
      throw new Error("Cada aula precisa ter um identificador único.");
    }
    usedLessonIds.add(id);
    return {
      ...lesson,
      id,
      videoId: nextVideoId ?? undefined,
      order: index + 1,
      ...(moduleId ? { moduleId, moduleTitle: moduleSeeds.find((module) => module.id === moduleId)?.title } : {}),
    };
  });
  const lessonIdsByModule = new Map<string, string[]>();
  lessons.forEach((lesson) => {
    if (lesson.moduleId) {
      const current = lessonIdsByModule.get(lesson.moduleId) ?? [];
      current.push(lesson.id);
      lessonIdsByModule.set(lesson.moduleId, current);
    }
  });
  const modules = moduleSeeds.map((module, index) => ({
    ...module,
    title: module.title.trim() || `Módulo ${index + 1}`,
    order: index + 1,
    lessonIds: lessonIdsByModule.get(module.id) ?? [],
  }));
  const record: Course = {
    ...previous,
    title,
    category: data.category.trim() || "Backend",
    description: data.description.trim(),
    level: data.level ?? "Intermediário",
    videoSource: data.videoSource ?? previous.videoSource,
    youtubePlaylistUrl: data.youtubePlaylistUrl?.trim() || undefined,
    youtubePlaylistId: data.youtubePlaylistId || undefined,
    authorName: data.authorName,
    thumbnailUrl: data.thumbnailUrl,
    modules,
    lessons,
    modulesCount: modules.length,
    lessonsCount: lessons.length,
    status: lessons.length > 0 ? "PUBLISHED" : "DRAFT",
    learningPathStatus: lessons.length > 0 ? "AVAILABLE" : "COMING_SOON",
  };
  return record;
}

export function deleteCourse(courseId: string): void {
  if (CORPORATE_CATALOG.some((course) => course.id === courseId)) {
    throw new Error("Os cursos nativos do catálogo não podem ser excluídos.");
  }
  const courses = readCustomCourses(undefined, true);
  if (!courses.some((course) => course.id === courseId)) {
    throw new Error("Curso customizado não encontrado.");
  }
  const wasActive = readActiveCourseIdFromStorage() === courseId;
  writeCustomCourses(courses.filter((course) => course.id !== courseId));
  if (wasActive) {
    try {
      window.localStorage.setItem(ACTIVE_COURSE_STORAGE_KEY, DEFAULT_COURSE_ID);
    } catch {
      // The deleted active ID is no longer resolvable; the next read falls back to native Java.
    }
    setProgressCourseId(DEFAULT_COURSE_ID);
  }
  notifyCatalogChanged();
}

export interface LocalVideoAsset {
  conceptId: string;
  file: string;
  defaultTitle: string;
  url: string;
}

export interface LocalVideoPairingRow {
  id: string;
  title: string;
  file: string;
}

export function getLocalVideoAssets(): LocalVideoAsset[] {
  const conceptTitles = new Map(concepts.map((concept) => [concept.id, concept.title]));
  const manifestRecord = videoManifest as Record<string, { file: string }>;

  return Object.entries(manifestRecord)
    .filter(([, entry]) => typeof entry?.file === "string" && entry.file.endsWith(".mp4"))
    .map(([conceptId, entry]) => ({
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

export async function getVerifiedLocalVideoAssets(
  fetchImpl?: typeof fetch,
): Promise<LocalVideoAsset[]> {
  const candidates = getLocalVideoAssets();
  if (candidates.length === 0) {
    return [];
  }
  return filterAvailableLocalVideos(candidates, fetchImpl);
}

function makeEditorLessonId(courseId: string, token: string, used: Set<string>): string {
  const safeToken = slugifyCourseTitle(token) || "video";
  const base = `${courseId}--lesson--${safeToken}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}--${suffix++}`;
  }
  used.add(candidate);
  return candidate;
}

export function buildLinkedLocalLessons(params: {
  draftId: string;
  currentModules: readonly CourseModuleItem[];
  currentLessons: readonly CourseVideoLesson[];
  pairings: readonly LocalVideoPairingRow[];
  availableFiles: ReadonlySet<string>;
  replace: boolean;
}): { modules: CourseModuleItem[]; lessons: CourseVideoLesson[] } {
  const { draftId, currentModules, currentLessons, pairings, availableFiles, replace } = params;
  const validPairings = pairings.filter(
    (row) => Boolean(row.file) && availableFiles.has(row.file) && Boolean(row.title.trim()),
  );
  if (validPairings.length === 0) {
    return {
      modules: [...currentModules],
      lessons: [...currentLessons],
    };
  }

  const firstModule: CourseModuleItem = currentModules[0] ?? {
    id: `${draftId}--module--1`,
    title: "Módulo 1",
    order: 1,
    lessonIds: [],
  };
  const nextModules = currentModules.length > 0 ? [...currentModules] : [firstModule];
  const existingByFile = new Map(
    currentLessons
      .filter((lesson) => lesson.source === "local-mp4" && lesson.localFile)
      .map((lesson) => [lesson.localFile!, lesson] as const),
  );
  const usedIds = new Set(replace ? [] : currentLessons.map((lesson) => lesson.id));

  const linked: CourseVideoLesson[] = validPairings
    .filter((row) => replace || !existingByFile.has(row.file))
    .map((row) => {
      const matched = existingByFile.get(row.file);
      const id =
        matched && !usedIds.has(matched.id)
          ? (usedIds.add(matched.id), matched.id)
          : makeEditorLessonId(draftId, `local-${row.file.replace(/\.mp4$/i, "")}`, usedIds);
      return {
        id,
        order: 0,
        title: row.title.trim(),
        moduleId: firstModule.id,
        moduleTitle: firstModule.title,
        source: "local-mp4" as const,
        localFile: row.file,
        videoUrl: videoAssetUrl(row.file),
      };
    });

  const retained = replace ? [] : currentLessons;
  const combined = [...retained, ...linked].map((lesson, order) => ({
    ...lesson,
    order: order + 1,
  }));

  return {
    modules: nextModules.map((module, order) => ({
      ...module,
      order: order + 1,
      lessonIds: combined.filter((lesson) => lesson.moduleId === module.id).map((lesson) => lesson.id),
    })),
    lessons: combined,
  };
}

export function resolveCourseEditorSubmission(params: {
  draftId: string;
  initialCourse?: Course | null;
  modules: readonly CourseModuleItem[];
  lessons: readonly CourseVideoLesson[];
}):
  | {
      ok: true;
      modules: CourseModuleItem[];
      lessons: CourseVideoLesson[];
      videoSource: VideoIngestionSource;
    }
  | { ok: false; error: string } {
  const { draftId, initialCourse = null, modules, lessons } = params;
  const usedIds = new Set(lessons.map((lesson) => lesson.id));
  const resolvedLessons: CourseVideoLesson[] = [];

  for (let index = 0; index < lessons.length; index += 1) {
    const lesson = lessons[index];
    if (!lesson.title.trim()) {
      return { ok: false, error: `Informe o título da aula ${index + 1}.` };
    }

    if (lesson.source === "local-mp4") {
      const localFile = lesson.localFile?.trim() ?? "";
      if (!localFile && !lesson.videoUrl.trim()) {
        return { ok: false, error: `Selecione um arquivo .mp4 válido para a aula ${index + 1}.` };
      }
      const oldLesson = initialCourse?.lessons?.find((item) => item.id === lesson.id);
      const id =
        oldLesson && oldLesson.localFile && localFile && oldLesson.localFile !== localFile
          ? makeEditorLessonId(draftId, `local-${localFile.replace(/\.mp4$/i, "")}`, usedIds)
          : lesson.id;
      resolvedLessons.push({
        ...lesson,
        id,
        order: index + 1,
        title: lesson.title.trim(),
        source: "local-mp4",
        localFile: localFile || undefined,
        videoUrl: lesson.videoUrl.trim() || videoAssetUrl(localFile),
      });
      continue;
    }

    const rawVideoUrl = lesson.videoUrl.trim();
    const videoId = (rawVideoUrl ? extractYouTubeVideoId(rawVideoUrl) : undefined) ?? undefined;
    if (rawVideoUrl && !videoId) {
      return { ok: false, error: `O link da aula ${index + 1} não é um vídeo válido do YouTube.` };
    }
    const oldLesson = initialCourse?.lessons?.find((item) => item.id === lesson.id);
    const oldVideoId = oldLesson?.videoId ?? extractYouTubeVideoId(oldLesson?.videoUrl ?? "");
    const id =
      oldVideoId && videoId && oldVideoId !== videoId
        ? makeEditorLessonId(draftId, videoId, usedIds)
        : lesson.id;
    resolvedLessons.push({
      ...lesson,
      id,
      order: index + 1,
      title: lesson.title.trim(),
      videoId,
      source: "youtube-playlist",
      ...(videoId
        ? {
            videoUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?playsinline=1&rel=0`,
          }
        : { videoUrl: "" }),
    });
  }

  let resolvedModules = [...modules];
  if (resolvedLessons.length > 0 && resolvedModules.length === 0) {
    resolvedModules = [
      {
        id: `${draftId}--module--1`,
        title: "Módulo 1",
        order: 1,
        lessonIds: [],
      },
    ];
  }

  const normalizedLessons = resolvedLessons.map((lesson) => ({
    ...lesson,
    ...(lesson.moduleId && resolvedModules.some((module) => module.id === lesson.moduleId)
      ? {}
      : resolvedModules[0]
        ? { moduleId: resolvedModules[0].id, moduleTitle: resolvedModules[0].title }
        : {}),
  }));

  resolvedModules = resolvedModules.map((module, index) => ({
    ...module,
    title: module.title.trim() || `Módulo ${index + 1}`,
    description: module.description?.trim() ?? "",
    order: index + 1,
    lessonIds: normalizedLessons
      .filter((lesson) => lesson.moduleId === module.id)
      .map((lesson) => lesson.id),
  }));

  const hasLocal = normalizedLessons.some((lesson) => lesson.source === "local-mp4");
  const hasYouTube = normalizedLessons.some((lesson) => lesson.source !== "local-mp4");
  const effectiveVideoSource: VideoIngestionSource =
    hasLocal && !hasYouTube
      ? "local-mp4"
      : normalizedLessons.length > 0
        ? "youtube-playlist"
        : (initialCourse?.videoSource ?? "youtube-playlist");

  return {
    ok: true,
    modules: resolvedModules,
    lessons: normalizedLessons,
    videoSource: effectiveVideoSource,
  };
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

  notifyCatalogChanged();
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
    event.key !== CUSTOM_COURSES_STORAGE_KEY &&
    event.key !== null
  ) {
    return;
  }

  if (
    event.key === ACTIVE_COURSE_STORAGE_KEY ||
    event.key === CUSTOM_COURSES_STORAGE_KEY ||
    event.key === null
  ) {
    setProgressCourseId(readActiveCourseIdFromStorage());
  }

  notifyCatalogChanged();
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
  return getUserCourseIfAvailable(userId, fallbackCourseId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);
}

export function getUserCourseIfAvailable(
  userId: string,
  fallbackCourseId?: string,
): Course | null {
  const map = readUserEnrollmentsMap();
  const candidate = map[userId] ?? fallbackCourseId ?? DEFAULT_COURSE_ID;
  const course = getCourseById(candidate);
  return isLearningPathAvailable(course) ? course : null;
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

  notifyCatalogChanged();
  return target;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", handleCourseStorage);
}

setProgressCourseId(readActiveCourseIdFromStorage());
