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

function attachCourse(user: User): User {
  return {
    ...user,
    courseId: getUserCourseId(user.id, user.courseId),
  };
}

export async function listUsers(filters: UserFilters = {}): Promise<User[]> {
  const query = new URLSearchParams();

  if (filters.search?.trim()) {
    query.set("search", filters.search.trim());
  }

  if (filters.role) {
    query.set("role", filters.role);
  }

  if (filters.status) {
    query.set("status", filters.status);
  }

  const text = query.toString();
  const users = (await api<{ users: User[] }>(`users${text ? `?${text}` : ""}`)).users.map(attachCourse);

  if (filters.courseId) {
    return users.filter((user) => user.courseId === filters.courseId);
  }

  return users;
}

export async function createUser(input: NewUserInput): Promise<User> {
  const { user } = await api<{ user: User }>("users", { method: "POST", body: input });

  if (input.courseId) {
    setUserCourse(user.id, input.courseId);
  }

  notify.userCreated(fullName(user), user.role);

  return attachCourse(user);
}

export async function updateUser(id: string, changes: UserChanges): Promise<User> {
  const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}`, { method: "PATCH", body: changes });

  if (changes.courseId) {
    setUserCourse(user.id, changes.courseId);
  }

  notify.userUpdated(fullName(user));

  return attachCourse(user);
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

export function reportUserFailure(error: unknown): string {
  const message = describeApiError(error);

  notify.userFailure(message);

  return message;
}
