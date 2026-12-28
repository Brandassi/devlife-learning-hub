import { collection, doc, getCountFromServer, getDoc, getDocs, orderBy, query, updateDoc, where, writeBatch } from "firebase/firestore";
import type { DocumentData } from "firebase/firestore";
import { PERMISSIONS, permissionsFor } from "../identity/permissions";
import type { User, UserRole } from "../identity/identity";
import { getFirebase } from "../firebase/firebaseApp";
import { ApiError } from "./authClient";
import type { ApiOptions } from "./authClient";
import { profileToUser } from "./firebaseAuthService";

// The accounts and the leadership's screens on Cloud Firestore. Everything the app asks of the Java bridge through
// api() ("users", "manager/...", "platform/...") is answered here when the build runs in Firebase mode, with the same
// shapes, so userService, managerService and platformService do not know the difference.
//
// What a Spark project cannot do without a server of ours is said plainly (NOT_SUPPORTED) and shown as such, never
// pretended: creating or deleting *another* person's Firebase account and changing somebody's password.
// See docs/firebase.md.

type Json = Record<string, unknown>;

const NOT_SUPPORTED = (what: string, reason = "depende do servidor Java e não existe no modo Firebase"): ApiError =>
  new ApiError("NOT_SUPPORTED", `${what} ${reason} (veja docs/firebase.md).`, 501);

const NEEDS_A_SERVER = "não é possível pelo navegador no plano gratuito do Firebase, que não tem um servidor nosso";

function who(): string {
  const uid = getFirebase().auth.currentUser?.uid;

  if (!uid) {
    throw new ApiError("UNAUTHENTICATED", "Entre novamente para continuar.", 401);
  }

  return uid;
}

// What a Firestore failure means to the person looking at a screen of the leadership.
function failure(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  const code = (error as { code?: string } | null)?.code;

  if (code === "permission-denied") {
    return new ApiError("FORBIDDEN", "Esta conta não tem permissão para esta operação.", 403);
  }

  if (code === "unavailable" || code === "deadline-exceeded") {
    return new ApiError("SERVER_UNREACHABLE", "Sem conexão com o Firebase. Verifique a internet e tente de novo.", 0);
  }

  if (code === "not-found") {
    return new ApiError("NOT_FOUND", "Registro não encontrado.", 404);
  }

  if (code === "resource-exhausted") {
    return new ApiError("QUOTA_EXCEEDED", "A cota diária gratuita do Firebase foi atingida temporariamente. Seus dados locais continuam seguros; tente novamente mais tarde.", 429);
  }

  return new ApiError("INTERNAL", error instanceof Error ? error.message : "Erro inesperado no Firebase.", 500);
}

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

async function allUsers(): Promise<User[]> {
  const { db } = getFirebase();
  const page = await getDocs(collection(db, "users"));

  return page.docs.map((item) => profileToUser(item.id, item.data())).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "pt-BR"));
}

// Users ----------------------------------------------------------------------------------------------------------

async function listUsers(params: URLSearchParams): Promise<{ users: User[] }> {
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const role = params.get("role");
  const status = params.get("status");
  const users = (await allUsers()).filter(
    (user) =>
      (!role || user.role === role) &&
      (!status || user.status === status) &&
      (!search || [user.firstName, user.lastName, user.username, user.email].some((field) => field.toLowerCase().includes(search))),
  );

  return { users };
}

async function changeUser(id: string, changes: Json): Promise<{ user: User }> {
  const { db } = getFirebase();

  if (changes.password !== undefined || changes.confirmPassword !== undefined) {
    throw NOT_SUPPORTED("Trocar a senha de outra pessoa", `${NEEDS_A_SERVER}: use “Esqueci minha senha” na tela de entrada`);
  }

  const patch: Json = { updatedAt: new Date().toISOString() };
  const current = await getDoc(doc(db, "users", id));

  if (!current.exists()) {
    throw new ApiError("NOT_FOUND", "Usuário não encontrado.", 404);
  }

  if (typeof changes.email === "string" && changes.email.trim() !== (current.data().email ?? "")) {
    throw NOT_SUPPORTED("Trocar o e-mail de uma conta", "não é possível: o e-mail é o login do Firebase");
  }

  for (const field of ["firstName", "lastName", "phone"]) {
    if (typeof changes[field] === "string") {
      patch[field] = text(changes[field], field === "phone" ? 30 : 80);
    }
  }

  if (typeof changes.courseId === "string") {
    patch.courseId = text(changes.courseId, 80);
  }

  if (typeof changes.role === "string") {
    patch.role = changes.role;
  }

  await updateDoc(doc(db, "users", id), patch);

  return { user: profileToUser(id, { ...current.data(), ...patch }) };
}

async function setStatus(id: string, status: "ACTIVE" | "DISABLED"): Promise<{ user: User }> {
  const { db } = getFirebase();
  const reference = doc(db, "users", id);
  const updatedAt = new Date().toISOString();

  await updateDoc(reference, { status, updatedAt });

  return { user: profileToUser(id, (await getDoc(reference)).data() ?? {}) };
}

async function progressOf(id: string): Promise<Json> {
  const { db } = getFirebase();
  const page = await getDocs(query(collection(db, "users", id, "records"),
    where("section", "in", ["progress", "practice"]), where("deleted", "==", false)));
  const concepts: Record<string, unknown> = {};
  const attempts: Record<string, unknown> = {};
  let lastConceptId: string | null = null;

  for (const item of page.docs) {
    const record = item.data();
    const value: unknown = typeof record.valueJson === "string" ? JSON.parse(record.valueJson) : null;

    if (record.section === "progress" && record.key === "@last") {
      lastConceptId = typeof (value as Json | null)?.conceptId === "string" ? ((value as Json).conceptId as string) : null;
    } else if (record.section === "progress") {
      concepts[record.key as string] = value;
    } else if (record.section === "practice") {
      attempts[record.key as string] = value;
    }
  }

  return { userId: id, lastConceptId, concepts, exerciseAttempts: attempts };
}

// Manager feedback --------------------------------------------------------------------------------------------------

function feedbackOf(id: string, data: DocumentData): Json {
  return { id, ...data };
}

async function ownProfileName(): Promise<string> {
  const { db } = getFirebase();
  const data = (await getDoc(doc(db, "users", who()))).data() ?? {};

  return `${text(data.firstName, 80)} ${text(data.lastName, 80)}`.trim() || "Liderança";
}

async function feedbackFor(studentId: string): Promise<Array<{ id: string; data: DocumentData }>> {
  const { db } = getFirebase();
  const page = await getDocs(query(collection(db, "feedback"), where("studentId", "==", studentId), orderBy("createdAt", "desc")));

  return page.docs.map((item) => ({ id: item.id, data: item.data() }));
}

async function saveFeedback(body: Json): Promise<{ feedback: Json }> {
  const { db } = getFirebase();
  const studentId = text(body.studentId, 128);
  const goal = text(body.goal, 255);

  if (!studentId) {
    throw new ApiError("VALIDATION", "Informe o colaborador para salvar o direcionamento.", 400, "studentId");
  }

  if (!goal) {
    throw new ApiError("VALIDATION", "A meta da sprint é obrigatória.", 400, "goal");
  }

  const now = new Date().toISOString();
  const reference = doc(collection(db, "feedback"));
  const batch = writeBatch(db);

  // The new direction replaces the active one: the previous one is archived, never lost.
  for (const previous of await feedbackFor(studentId)) {
    if (previous.data.status !== "ARCHIVED") {
      batch.update(doc(db, "feedback", previous.id), { status: "ARCHIVED", updatedAt: now });
    }
  }

  const data = {
    studentId,
    managerId: who(),
    managerName: await ownProfileName(),
    goal,
    notes: text(body.notes, 4000),
    studentReply: "",
    studentAckAt: null,
    sprintTag: text(body.sprintTag, 64),
    feedbackType: "SPRINT",
    status: "ACTIVE",
    alignmentStatus: "NOVO",
    createdAt: now,
    updatedAt: now,
  };

  batch.set(reference, data);
  await batch.commit();

  return { feedback: feedbackOf(reference.id, data) };
}

async function patchFeedback(id: string, patch: Json): Promise<{ feedback: Json }> {
  const { db } = getFirebase();
  const reference = doc(db, "feedback", id);
  const updatedAt = new Date().toISOString();

  await updateDoc(reference, { ...patch, updatedAt });

  return { feedback: feedbackOf(id, (await getDoc(reference)).data() ?? {}) };
}

// Platform statistics ----------------------------------------------------------------------------------------------
// Counted from the accounts and the learners' records (an administrator reads them; the rules allow ADMIN and MANAGER).
// The platform is small, so reading each learner's lesson records is cheap; the volume figures use count queries.

const DAY_MS = 86_400_000;
const TIMELINE_DAYS = 14;

async function mapInBatches<T, R>(items: readonly T[], task: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  for (let index = 0; index < items.length; index += 10) {
    result.push(...await Promise.all(items.slice(index, index + 10).map(task)));
  }
  return result;
}

function parsedValue(record: DocumentData): Json | null {
  try {
    const value: unknown = typeof record.valueJson === "string" ? JSON.parse(record.valueJson) : null;

    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
  } catch {
    return null;
  }
}

async function recordsOf(uid: string, section: string): Promise<Json[]> {
  const { db } = getFirebase();
  const page = await getDocs(query(collection(db, "users", uid, "records"), where("section", "==", section), where("deleted", "==", false)));

  return page.docs.filter((item) => item.data().key !== "@last").map((item) => parsedValue(item.data())).filter((value): value is Json => value !== null);
}

async function platformSummary(): Promise<Json> {
  const users = await allUsers();
  const count = (role: UserRole): number => users.filter((user) => user.role === role).length;
  let completed = 0;
  let inProgress = 0;

  const progressByUser = await mapInBatches(users, (user) => recordsOf(user.id, "progress"));
  for (const lessons of progressByUser) {
    for (const lesson of lessons) {
      if (lesson.status === "COMPLETED") completed += 1;
      else if (lesson.status === "IN_PROGRESS") inProgress += 1;
    }
  }

  return {
    users: {
      total: users.length,
      students: count("STUDENT"),
      administrators: count("ADMIN"),
      managers: count("MANAGER"),
      moderators: count("MODERATOR"),
      active: users.filter((user) => user.status === "ACTIVE").length,
      disabled: users.filter((user) => user.status === "DISABLED").length,
    },
    learning: { completedLessons: completed, inProgressLessons: inProgress },
  };
}

// The day (UTC, YYYY-MM-DD) of a moment, or null when it is not one.
const dayOf = (moment: unknown): string | null => (typeof moment === "string" && !Number.isNaN(Date.parse(moment)) ? new Date(moment).toISOString().slice(0, 10) : null);

async function platformAnalytics(): Promise<Json> {
  const { db } = getFirebase();
  const users = await allUsers();
  const since = new Date(Date.now() - (TIMELINE_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  const days = new Map<string, { started: number; completed: number }>();
  const rows: Record<string, number> = { progress: 0, timeline: 0, practice: 0, reviews: 0, events: 0 };
  let completedConcepts = 0;

  const perUser = await mapInBatches(users, async (user) => {
    const records = collection(db, "users", user.id, "records");
    const countSection = (section: string) => getCountFromServer(query(records, where("section", "==", section), where("deleted", "==", false)));
    const [marker, progress, practice, reviews, events, timeline] = await Promise.all([
      getDoc(doc(db, "users", user.id, "records", `progress__${encodeURIComponent("@last")}`)),
      countSection("progress"),
      countSection("practice"),
      countSection("reviews"),
      getCountFromServer(collection(db, "users", user.id, "events")),
      recordsOf(user.id, "timeline"),
    ]);
    return {
      progress: progress.data().count - (marker.exists() && marker.data().deleted === false ? 1 : 0),
      practice: practice.data().count,
      reviews: reviews.data().count,
      events: events.data().count,
      timeline,
    };
  });
  for (const { progress, practice, reviews, events, timeline } of perUser) {
    rows.progress += progress;
    rows.practice += practice;
    rows.reviews += reviews;
    rows.events += events;
    rows.timeline += timeline.length;

    for (const entry of timeline) {
      const started = dayOf(entry.startedAt);
      const finished = dayOf(entry.completedAt);

      if (finished !== null) completedConcepts += 1;

      for (const [day, kind] of [[started, "started"], [finished, "completed"]] as const) {
        if (day !== null && day >= since) {
          const counts = days.get(day) ?? { started: 0, completed: 0 };

          counts[kind] += 1;
          days.set(day, counts);
        }
      }
    }
  }

  const timelineByDay = [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([day, counts]) => [
      { day, type: "lesson_started", total: counts.started },
      { day, type: "lesson_completed", total: counts.completed },
    ]);

  return { rows, completedConcepts, timelineByDay };
}

// The router ----------------------------------------------------------------------------------------------------------

export async function firebaseApi<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const [route, queryText = ""] = path.split("?");
  const parts = route.split("/").map(decodeURIComponent);
  const body = (typeof options.body === "object" && options.body !== null ? options.body : {}) as Json;

  try {
    const answer = await dispatch(method, parts, new URLSearchParams(queryText), body);

    return answer as T;
  } catch (error) {
    throw failure(error);
  }
}

async function dispatch(method: string, parts: string[], params: URLSearchParams, body: Json): Promise<unknown> {
  const [area, second, third] = parts;

  if (area === "users") {
    if (parts.length === 1 && method === "GET") return listUsers(params);
    if (parts.length === 1 && method === "POST") throw NOT_SUPPORTED("Criar a conta de outra pessoa", `${NEEDS_A_SERVER}: cada pessoa usa “Criar conta” na tela de entrada e depois a liderança ajusta o papel aqui`);
    if (parts.length === 2 && method === "PUT") return changeUser(second, body);
    if (parts.length === 2 && method === "DELETE") throw NOT_SUPPORTED("Excluir uma conta", "não existe: no Firebase as contas são desativadas");
    if (parts.length === 3 && third === "delete") throw NOT_SUPPORTED("Excluir uma conta", "não existe: no Firebase as contas são desativadas");
    if (parts.length === 3 && third === "disable" && method === "POST") return setStatus(second, "DISABLED");
    if (parts.length === 3 && third === "activate" && method === "POST") return setStatus(second, "ACTIVE");
    if (parts.length === 3 && third === "progress" && method === "GET") return progressOf(second);
  }

  if (area === "manager") {
    if (second === "students" && method === "GET") {
      return { users: (await allUsers()).filter((user) => user.role === "STUDENT" && user.status === "ACTIVE") };
    }

    if (second === "feedback") {
      if (parts.length === 2 && method === "POST") return saveFeedback(body);

      if (parts.length === 3 && method === "GET") {
        const active = (await feedbackFor(third)).find((item) => item.data.status !== "ARCHIVED");

        return { feedback: active ? feedbackOf(active.id, active.data) : null };
      }

      if (parts.length === 4 && parts[3] === "history" && method === "GET") {
        return { history: (await feedbackFor(third)).map((item) => feedbackOf(item.id, item.data)) };
      }

      if (parts.length === 4 && parts[3] === "ack" && method === "POST") {
        return patchFeedback(third, { status: "ACKNOWLEDGED", alignmentStatus: "CIENTE", studentAckAt: new Date().toISOString() });
      }

      if (parts.length === 4 && parts[3] === "reply" && method === "POST") {
        const reply = text(body.reply, 2000);

        if (!reply) {
          throw new ApiError("VALIDATION", "A resposta ou dúvida é obrigatória.", 400, "reply");
        }

        return patchFeedback(third, { studentReply: reply, alignmentStatus: "EM_DISCUSSAO" });
      }

      if (parts.length === 4 && parts[3] === "status") {
        return patchFeedback(third, { status: text(body.status, 32) });
      }
    }
  }

  if (area === "platform" && second === "roles" && method === "GET") {
    const roles = Object.fromEntries((["ADMIN", "MANAGER", "MODERATOR", "STUDENT"] as UserRole[]).map((role) => [role, [...permissionsFor(role, PERMISSIONS)]]));

    return { permissions: [...PERMISSIONS], roles };
  }

  if (area === "platform" && second === "summary" && method === "GET") return platformSummary();
  if (area === "platform" && second === "analytics" && method === "GET") return platformAnalytics();

  throw new ApiError("NOT_FOUND", `O modo Firebase não tem a rota ${method} /${parts.join("/")}.`, 404);
}
