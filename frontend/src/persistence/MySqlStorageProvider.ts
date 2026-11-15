import { storageState } from "./healthBody";
import { StorageError, toRemoteCode } from "./errors";
import { reportRejected, requestHeaders } from "./requestAuth";
import type { StorageErrorCode } from "./errors";
import type { StorageHealth, StorageProvider } from "./StorageProvider";
import {
  sanitizeMastery,
  sanitizeNotes,
  sanitizePractice,
  sanitizeProgress,
  sanitizeReviews,
  sanitizeTimeline,
  sanitizeXP,
} from "./sanitize";
import { BACKUP_VERSION } from "./schema";
import type { BackupFile, SnapshotPayload } from "./schema";
import { isEmptySnapshot } from "./snapshot";

// MySQL, through the Java bridge (com.devlife.persistence.StorageApiServer):
// a browser cannot speak JDBC, so the Java MySqlStorageProvider sits behind a
// small HTTP API on this machine and this class is its client.

const LOAD_TIMEOUT_MS = 4_000;
const SAVE_TIMEOUT_MS = 15_000;

interface ErrorBody {
  error?: { code?: unknown; message?: unknown };
}

export async function request(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<unknown> {
  const { timeoutMs = LOAD_TIMEOUT_MS, ...options } = init;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;

  try {
    response = await fetch(url, {
      ...options,
      headers: { ...requestHeaders(), ...(options.headers as Record<string, string> | undefined) },
      signal: controller.signal,
    });
  } catch (error) {
    throw new StorageError(
      "SERVER_UNREACHABLE",
      "O servidor de persistência não respondeu",
      error instanceof Error ? error.message : undefined,
    );
  } finally {
    window.clearTimeout(timer);
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new StorageError(
      "SERVER_UNREACHABLE",
      "O servidor de persistência respondeu algo inesperado",
      `HTTP ${response.status}`,
    );
  }

  if (!response.ok) {
    const failure = (body as ErrorBody | null)?.error;
    const code: StorageErrorCode = toRemoteCode(failure?.code);

    reportRejected(response.status, typeof failure?.code === "string" ? failure.code : null);

    throw new StorageError(
      code,
      typeof failure?.message === "string" ? failure.message : `HTTP ${response.status}`,
    );
  }

  return body;
}

export class MySqlStorageProvider implements StorageProvider {
  readonly name = "mysql";
  private readonly resolveApiUrl: () => string;

  // The URL is read at each request: it may be switched (platform/runtime/apiUrl) after this is created.
  constructor(apiUrl: string | (() => string)) {
    this.resolveApiUrl = typeof apiUrl === "string" ? () => apiUrl : apiUrl;
  }

  private get apiUrl(): string {
    return this.resolveApiUrl();
  }

  private load(path: string): Promise<unknown> {
    return request(`${this.apiUrl}/api/${path}`);
  }

  private save(path: string, body: unknown): Promise<void> {
    return request(`${this.apiUrl}/api/${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeoutMs: SAVE_TIMEOUT_MS,
    }).then(() => undefined);
  }

  // The bridge answers an empty section for a learner with no data; a load
  // here turns that into null, the way the contract says.
  async loadProgress() {
    const section = sanitizeProgress(await this.load("progress")).value;

    return Object.keys(section.concepts).length === 0 ? null : section;
  }

  saveProgress(progress: Parameters<StorageProvider["saveProgress"]>[0]) {
    return this.save("progress", progress);
  }

  async loadTimeline() {
    const section = sanitizeTimeline(await this.load("timeline")).value;

    return section.lessons.length === 0 ? null : section;
  }

  saveTimeline(timeline: Parameters<StorageProvider["saveTimeline"]>[0]) {
    return this.save("timeline", timeline);
  }

  async loadReviews() {
    const section = sanitizeReviews(await this.load("reviews")).value;

    return Object.keys(section.schedule).length === 0 ? null : section;
  }

  saveReviews(reviews: Parameters<StorageProvider["saveReviews"]>[0]) {
    return this.save("reviews", reviews);
  }

  async loadExercises() {
    const section = sanitizePractice(await this.load("practice")).value;

    return Object.keys(section.results).length === 0 ? null : section;
  }

  saveExercises(practice: Parameters<StorageProvider["saveExercises"]>[0]) {
    return this.save("practice", practice);
  }

  async loadXP() {
    const section = sanitizeXP(await this.load("xp")).value;

    return Object.keys(section.awards).length === 0 ? null : section;
  }

  saveXP(xp: Parameters<StorageProvider["saveXP"]>[0]) {
    return this.save("xp", xp);
  }

  async loadMastery() {
    const section = sanitizeMastery(await this.load("mastery")).value;

    return Object.keys(section.concepts).length === 0 ? null : section;
  }

  saveMastery(mastery: Parameters<StorageProvider["saveMastery"]>[0]) {
    return this.save("mastery", mastery);
  }

  async loadNotes() {
    const section = sanitizeNotes(await this.load("notes")).value;

    return Object.keys(section.concepts).length === 0 ? null : section;
  }

  saveNotes(notes: Parameters<StorageProvider["saveNotes"]>[0]) {
    return this.save("notes", notes);
  }

  async loadSnapshot(): Promise<BackupFile | null> {
    const raw = (await this.load("snapshot")) as Record<string, unknown>;
    const snapshot: BackupFile = {
      version: BACKUP_VERSION,
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
      progress: sanitizeProgress(raw.progress).value,
      timeline: sanitizeTimeline(raw.timeline).value,
      reviews: sanitizeReviews(raw.reviews).value,
      practice: sanitizePractice(raw.practice).value,
      xp: sanitizeXP(raw.xp).value,
      notes: sanitizeNotes(raw.notes).value,
      mastery: sanitizeMastery(raw.mastery).value,
    };

    return isEmptySnapshot(snapshot) ? null : snapshot;
  }

  saveSnapshot(snapshot: SnapshotPayload) {
    return this.save("snapshot", snapshot);
  }

  // The bridge always answers; whether MySQL is behind it is in the body.
  async health(): Promise<StorageHealth> {
    try {
      const body = (await this.load("health")) as {
        status?: unknown;
        sync?: unknown;
        error?: { code?: unknown; message?: unknown; missingTables?: string[] };
      };
      const state = storageState(body);

      if (state === "ok" || state === "disabled") {
        return { status: state, provider: this.name };
      }

      return {
        status: "error",
        provider: this.name,
        error: {
          code: toRemoteCode(body.error?.code),
          message:
            typeof body.error?.message === "string" ? body.error.message : "MySQL indisponível",
          missingTables: body.error?.missingTables,
        },
      };
    } catch (error) {
      const failure =
        error instanceof StorageError
          ? error
          : new StorageError("SERVER_UNREACHABLE", "O servidor de persistência não respondeu");

      return {
        status: "error",
        provider: this.name,
        error: { code: failure.code, message: failure.message },
      };
    }
  }
}
