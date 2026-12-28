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

export const AUTH_BROADCAST_CHANNEL = "devlife.auth.channel.v1";
export const AUTH_LOGOUT_SIGNAL_KEY = "devlife.auth.logout.v1";

export type CrossTabLogoutReason = "signed-out" | "session-expired";

export interface CrossTabLogoutSignal {
  type: "LOGOUT";
  reason: CrossTabLogoutReason;
  at: number;
  originId: string;
}

const tabOriginId =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function parseLogoutSignal(value: unknown): CrossTabLogoutSignal | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const candidate = value as Partial<CrossTabLogoutSignal>;
  if (candidate.type !== "LOGOUT" || typeof candidate.originId !== "string") {
    return null;
  }
  const reason: CrossTabLogoutReason =
    candidate.reason === "session-expired" ? "session-expired" : "signed-out";
  return {
    type: "LOGOUT",
    reason,
    at: typeof candidate.at === "number" ? candidate.at : Date.now(),
    originId: candidate.originId,
  };
}

export function notifyCrossTabLogout(reason: CrossTabLogoutReason = "signed-out"): void {
  const signal: CrossTabLogoutSignal = {
    type: "LOGOUT",
    reason,
    at: Date.now(),
    originId: tabOriginId,
  };

  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      channel.postMessage(signal);
      channel.close();
    } catch {
      // BroadcastChannel unavailable or blocked: storage event fallback still runs.
    }
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(AUTH_LOGOUT_SIGNAL_KEY, JSON.stringify(signal));
    } catch {
      // Storage blocked: BroadcastChannel already notified same-origin tabs when supported.
    }
  }
}

export function subscribeToCrossTabLogout(
  onLogout: (reason: CrossTabLogoutReason) => void,
): () => void {
  let channel: BroadcastChannel | null = null;

  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      (channel as unknown as { unref?: () => void }).unref?.();
      channel.onmessage = (event: MessageEvent) => {
        const signal = parseLogoutSignal(event.data);
        if (signal && signal.originId !== tabOriginId) {
          onLogout(signal.reason);
        }
      };
    } catch {
      channel = null;
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === AUTH_LOGOUT_SIGNAL_KEY && event.newValue !== null) {
      try {
        const signal = parseLogoutSignal(JSON.parse(event.newValue));
        if (signal && signal.originId !== tabOriginId) {
          onLogout(signal.reason);
        }
      } catch {
        onLogout("signed-out");
      }
      return;
    }

    if (
      (event.key === "devlife.auth.token.v1" ||
        event.key === "devlife.auth.local-session.v1" ||
        event.key === "devlife.auth.firebase-profile.v1") &&
      event.newValue === null
    ) {
      try {
        if (window.localStorage.getItem(event.key) !== null) {
          return;
        }
      } catch {
        // Proceed with conservative sign-out when storage cannot be inspected.
      }
      onLogout("signed-out");
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }

  return () => {
    if (channel !== null) {
      try {
        channel.onmessage = null;
        channel.close();
      } catch {
        // Ignore channel close errors.
      }
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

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
      return "O servidor da Devlife não respondeu. Verifique se a ponte Java está em execução.";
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
