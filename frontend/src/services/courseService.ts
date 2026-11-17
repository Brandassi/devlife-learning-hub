import { concepts, knowledgeAreas } from "./generatedData";
import { calculatePercentage, getProgressSnapshot } from "./progressService";
import type { Course } from "../types/Course";

export const ACTIVE_COURSE_STORAGE_KEY = "devlife.active_course.v1";
export const USER_ENROLLMENTS_STORAGE_KEY = "devlife.user_enrollments.v1";
export const DEFAULT_COURSE_ID = "java-se-completo";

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
  },
  {
    id: "react-typescript-core",
    slug: "react-typescript-core",
    title: "React & Engenharia de Front-end",
    category: "Frontend",
    description:
      "Descrição",
    icon: "layout",
    modulesCount: 6,
    lessonsCount: 48,
    isDefault: false,
    status: "PUBLISHED",
  },
  {
    id: "cloud-devops-retail",
    slug: "cloud-devops-retail",
    title: "Cloud & DevOps para Retail Tech",
    category: "DevOps",
    description:
      "Descrição",
    icon: "cloud",
    modulesCount: 5,
    lessonsCount: 36,
    isDefault: false,
    status: "PUBLISHED",
  },
];

const listeners = new Set<() => void>();

function readActiveCourseIdFromStorage(): string {
  if (typeof window === "undefined") {
    return DEFAULT_COURSE_ID;
  }

  try {
    const stored = window.localStorage.getItem(ACTIVE_COURSE_STORAGE_KEY)?.trim();
    if (stored && CORPORATE_CATALOG.some((course) => course.id === stored || course.slug === stored)) {
      return stored;
    }
  } catch {
    // Ignore storage access errors and fall back to the default canonical course.
  }

  return DEFAULT_COURSE_ID;
}

function withDynamicProgress(course: Course): Course {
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

  return { ...course, progress: 0 };
}

export function getCourses(): Course[] {
  return CORPORATE_CATALOG.map(withDynamicProgress);
}

export function getCourseById(id: string): Course | undefined {
  const found = CORPORATE_CATALOG.find((course) => course.id === id || course.slug === id);
  return found ? withDynamicProgress(found) : undefined;
}

export function getActiveCourse(): Course {
  const activeId = readActiveCourseIdFromStorage();
  return getCourseById(activeId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);
}

export function setActiveCourse(courseId: string): Course {
  const target = getCourseById(courseId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);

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
  return getCourseById(candidate)?.id ?? DEFAULT_COURSE_ID;
}

export function getUserCourse(userId: string, fallbackCourseId?: string): Course {
  const courseId = getUserCourseId(userId, fallbackCourseId);
  return getCourseById(courseId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);
}

export function setUserCourse(userId: string, courseId: string): Course {
  const target = getCourseById(courseId) ?? withDynamicProgress(CORPORATE_CATALOG[0]);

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
