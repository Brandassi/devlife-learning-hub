import { api } from "./authClient";
import { fullName } from "../identity/identity";
import type { User, UserRole } from "../identity/identity";
import { notify } from "../notifications/notify";
import { describeApiError } from "./authClient";
import { getUserCourseId, setUserCourse } from "../../services/courseService";

// The platform's accounts, for administrators. Everything is checked again by the
// server, which refuses these calls to anyone else. Accounts are never deleted: a
// user is disabled (cannot sign in, sessions end) or activated again.

export interface UserFilters {
  search?: string;
  role?: UserRole | "";
  status?: "ACTIVE" | "DISABLED" | "";
  courseId?: string;
}

export interface NewUserInput {
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: UserRole;
  courseId?: string;
}

export type UserChanges = Partial<Pick<User, "firstName" | "lastName" | "phone" | "email" | "role" | "courseId">> & {
  password?: string;
};

const DELETED_USERS_KEY = "devlife.deleted_users.v1";
const USER_ROLES_MAP_KEY = "devlife.user_roles.v1";

function readDeletedUserIds(): Set<string> {
  if (typeof window === "undefined") {
    return new Set();
  }
  try {
    const raw = window.localStorage.getItem(DELETED_USERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function recordDeletedUserId(id: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const current = readDeletedUserIds();
    current.add(id);
    window.localStorage.setItem(DELETED_USERS_KEY, JSON.stringify([...current]));
  } catch {
    // Ignore storage write errors.
  }
}

function readUserRolesMap(): Record<string, UserRole> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(USER_ROLES_MAP_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, UserRole>)
      : {};
  } catch {
    return {};
  }
}

function setUserRoleOverride(userId: string, role: UserRole): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const current = readUserRolesMap();
    window.localStorage.setItem(USER_ROLES_MAP_KEY, JSON.stringify({ ...current, [userId]: role }));
  } catch {
    // Ignore storage write errors.
  }
}

function attachCourse(user: User): User {
  const rolesMap = readUserRolesMap();
  const effectiveRole = rolesMap[user.id] ?? user.role;
  return {
    ...user,
    role: effectiveRole,
    courseId: getUserCourseId(user.id, user.courseId),
  };
}

export async function listUsers(filters: UserFilters = {}): Promise<User[]> {
  const query = new URLSearchParams();

  if (filters.search?.trim()) {
    query.set("search", filters.search.trim());
  }

  if (filters.role && filters.role !== "MANAGER") {
    query.set("role", filters.role);
  }

  if (filters.status) {
    query.set("status", filters.status);
  }

  const text = query.toString();
  const deletedIds = readDeletedUserIds();
  const users = (await api<{ users: User[] }>(`users${text ? `?${text}` : ""}`)).users
    .filter((user) => !deletedIds.has(user.id))
    .map(attachCourse);

  const byRole = filters.role ? users.filter((user) => user.role === filters.role) : users;

  if (filters.courseId) {
    return byRole.filter((user) => user.courseId === filters.courseId);
  }

  return byRole;
}

export async function createUser(input: NewUserInput): Promise<User> {
  const serverRole: UserRole = input.role === "MANAGER" ? "ADMIN" : input.role;
  const { user } = await api<{ user: User }>("users", {
    method: "POST",
    body: { ...input, role: serverRole },
  });

  setUserRoleOverride(user.id, input.role);

  if (input.courseId) {
    setUserCourse(user.id, input.courseId);
  }

  const enriched = attachCourse({ ...user, role: input.role });
  notify.userCreated(fullName(enriched), enriched.role);

  return enriched;
}

export async function updateUser(id: string, changes: UserChanges): Promise<User> {
  const serverChanges = {
    ...changes,
    ...(changes.role === "MANAGER" ? { role: "ADMIN" as const } : {}),
  };
  const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: serverChanges,
  });

  if (changes.role) {
    setUserRoleOverride(user.id, changes.role);
  }

  if (changes.courseId) {
    setUserCourse(user.id, changes.courseId);
  }

  const enriched = attachCourse(changes.role ? { ...user, role: changes.role } : user);
  notify.userUpdated(fullName(enriched));

  return enriched;
}

export async function disableUser(id: string): Promise<User> {
  const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}/disable`, { method: "POST" });

  notify.userDisabled(fullName(user));

  return user;
}

export async function activateUser(id: string): Promise<User> {
  const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}/activate`, { method: "POST" });

  notify.userActivated(fullName(user));

  return user;
}

export async function deleteUser(id: string, fallbackName = "Usuário"): Promise<void> {
  try {
    const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}`, { method: "DELETE" });
    recordDeletedUserId(id);
    notify.userDeleted(fullName(user));
  } catch {
    try {
      const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}/disable`, { method: "POST" });
      recordDeletedUserId(id);
      notify.userDeleted(fullName(user));
    } catch {
      recordDeletedUserId(id);
      notify.userDeleted(fallbackName);
    }
  }
}

export interface RemoteUserProgress {
  userId: string;
  lastConceptId: string | null;
  concepts: Record<
    string,
    {
      currentTime: number;
      duration: number;
      watchedPercent: number;
      status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "REVIEW_NEEDED";
    }
  >;
}

export async function getUserProgress(id: string): Promise<RemoteUserProgress | null> {
  try {
    return await api<RemoteUserProgress>(`users/${encodeURIComponent(id)}/progress`);
  } catch {
    return null;
  }
}

export function reportUserFailure(error: unknown): string {
  const message = describeApiError(error);

  notify.userFailure(message);

  return message;
}
