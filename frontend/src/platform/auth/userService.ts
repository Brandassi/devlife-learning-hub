import { api, ApiError } from "./authClient";
import { isFirebaseMode } from "../../persistence/config";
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
  confirmPassword?: string;
};

function attachCourse(user: User): User {
  return {
    ...user,
    courseId: getUserCourseId(user.id, user.courseId),
  };
}

// The people the leadership follows (the executive panel): a read-only list the manager may ask for. Managing accounts
// is listUsers, which is for administrators.
export async function listCollaborators(): Promise<User[]> {
  return (await api<{ users: User[] }>("manager/students")).users.map(attachCourse);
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
  const { user } = await api<{ user: User }>("users", {
    method: "POST",
    body: input,
  });

  if (input.courseId) {
    setUserCourse(user.id, input.courseId);
  }

  const enriched = attachCourse(user);
  notify.userCreated(fullName(enriched), enriched.role);

  return enriched;
}

export async function updateUser(id: string, changes: UserChanges): Promise<User> {
  const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: changes,
  });

  if (changes.courseId) {
    setUserCourse(user.id, changes.courseId);
  }

  const enriched = attachCourse(user);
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
    notify.userDeleted(fullName(user));
  } catch {
    const { user } = await api<{ user: User }>(`users/${encodeURIComponent(id)}/delete`, { method: "POST" });
    notify.userDeleted(fullName(user) || fallbackName);
  }
}

export interface RemoteExerciseAttempt {
  conceptId?: string;
  correct: boolean;
  attempts: number;
  score: number;
  lastAnswer: string;
  lastAttemptAt?: string;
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
  exerciseAttempts?: Record<string, RemoteExerciseAttempt>;
}

export async function getUserProgress(id: string): Promise<RemoteUserProgress | null> {
  try {
    return await api<RemoteUserProgress>(`users/${encodeURIComponent(id)}/progress`);
  } catch {
    return null;
  }
}

export {
  ackFeedback,
  getManagerFeedback,
  getManagerFeedbackHistory,
  replyFeedback,
  saveManagerFeedback,
  updateFeedbackStatus,
} from "../../services/managerService";
export type {
  AlignmentStatus,
  ManagerFeedbackRecord,
  SaveManagerFeedbackInput,
} from "../../services/managerService";

// The signed-in person's own password. On Firebase it is reauthenticated with the current password and changed by the
// SDK (never through the administrative "users/{id}" call); the other modes keep asking the server.
export async function updateOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  if (isFirebaseMode()) {
    const { getFirebase } = await import("../firebase/firebaseApp");

    if (getFirebase().auth.currentUser?.uid !== userId) {
      throw new ApiError("FORBIDDEN", "Só é possível trocar a senha da própria conta.", 403);
    }

    await (await import("./firebaseAuthService")).changeOwnFirebasePassword(currentPassword, newPassword);
  } else {
    await api<{ user: User }>(`users/${encodeURIComponent(userId)}`, {
      method: "PUT",
      body: { password: newPassword, confirmPassword },
    });
  }

  notify.passwordUpdated();
}

export function reportUserFailure(error: unknown): string {
  const message = describeApiError(error);

  notify.userFailure(message);

  return message;
}
