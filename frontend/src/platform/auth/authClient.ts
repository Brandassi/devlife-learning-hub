import { persistenceConfig } from "../../persistence/config";
import { getCurrentDevice, getCurrentDeviceId } from "../device/deviceStore";
import { readToken } from "./tokenStore";

// The browser's way to the server's accounts: JSON over HTTP to the Java bridge,
// with the session token as a bearer token and the device that is asking.

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  // The form field a validation or conflict failure is about.
  readonly field: string | null;

  constructor(code: string, message: string, status: number, field: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

interface ErrorBody {
  error?: { code?: unknown; message?: unknown; field?: unknown };
}

const TIMEOUT_MS = 8_000;

// Called when the server says the session in use is no good any more.
let onRejected: (() => void) | null = null;

export function setSessionRejectionHandler(handler: (() => void) | null): void {
  onRejected = handler;
}

// Which device is asking: the server binds each session to a device its user owns, and
// shows the name the person gave it. The name travels encoded: it is free text.
export function deviceHeaders(): Record<string, string> {
  return {
    "X-DevLife-Device": getCurrentDeviceId(),
    "X-DevLife-Device-Name": encodeURIComponent(getCurrentDevice().name),
  };
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  // Only the sign-in calls opt out: there is no session yet.
  authenticated?: boolean;
  timeoutMs?: number;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  // Firebase mode: the same calls, answered by Cloud Firestore (platform/auth/firebaseApi). Imported on use.
  if (persistenceConfig.mode === "firebase") {
    return (await import("./firebaseApi")).firebaseApi<T>(path, options);
  }

  const { method = "GET", body, authenticated = true, timeoutMs = TIMEOUT_MS } = options;
  const headers: Record<string, string> = deviceHeaders();
  const stored = authenticated ? readToken() : null;

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (stored) {
    headers.Authorization = `Bearer ${stored.token}`;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;

  try {
    response = await fetch(`${persistenceConfig.apiUrl}/api/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError("SERVER_UNREACHABLE", "Não foi possível falar com o servidor da Devlife.", 0);
  } finally {
    window.clearTimeout(timer);
  }

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new ApiError("SERVER_UNREACHABLE", "O servidor respondeu algo inesperado.", response.status);
  }

  if (!response.ok) {
    const failure = (payload as ErrorBody | null)?.error;
    const code = typeof failure?.code === "string" ? failure.code : "INTERNAL";

    if (stored && response.status === 401) {
      onRejected?.();
    }

    throw new ApiError(
      code,
      typeof failure?.message === "string" ? failure.message : `HTTP ${response.status}`,
      response.status,
      typeof failure?.field === "string" ? failure.field : null,
    );
  }

  return payload as T;
}

// What to tell the person when a request fails: the server's own words when they
// are meant to be read (validation, login), ours when they are not.
export function describeApiError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Algo deu errado. Tente novamente.";
  }

  switch (error.code) {
    case "SERVER_UNREACHABLE":
      return persistenceConfig.mode === "firebase"
        ? error.message
        : "O servidor da Devlife não respondeu. Verifique se a ponte Java está em execução.";
    case "STORAGE_DISABLED":
      return "O servidor está em modo local. As contas exigem MySQL (storage.mode=hybrid ou mysql).";
    case "MISSING_SCHEMA":
    case "MISSING_DATABASE":
    case "DATABASE_UNAVAILABLE":
    case "CONNECTION_REFUSED":
    case "INVALID_CREDENTIALS":
      return "O banco de dados não está disponível. Tente novamente em instantes.";
    case "INTERNAL":
      return "O servidor encontrou um erro inesperado.";
    default:
      return error.message;
  }
}
