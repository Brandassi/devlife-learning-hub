import { persistenceConfig } from "../../persistence/config";

// GET /api/health: the bridge's own answer about the platform. It is public (no
// session needed) and always quick: the bridge answers from what its watchdog last
// saw, even when MySQL is down. When nothing answers at all, the bridge cannot be reached.
//
// A failed probe says WHY it failed, because "unavailable" alone cannot tell a bridge that
// is down from one the browser cannot reach (port not forwarded, blocked, wrong URL).

export type ComponentHealth = "UP" | "DOWN" | "DISABLED" | "UNKNOWN";

export interface HealthBody {
  status: ComponentHealth;
  database: ComponentHealth;
  authentication: ComponentHealth;
  sync: ComponentHealth;
  deviceRegistry: ComponentHealth;
  platformServices?: ComponentHealth;
  timestamp: string;
  error?: { code?: string };
}

export interface HealthFailure {
  // network: the request never got an answer (nothing listens, the port is not forwarded to this
  // browser, CORS or the network blocked it). timeout: no answer in time. http: an error status.
  // invalid: something answered, but not DevLife (e.g. a web page).
  kind: "network" | "timeout" | "http" | "invalid";
  detail: string;
}

export interface HealthProbe {
  url: string;
  health: HealthBody | null;
  failure: HealthFailure | null;
  ms: number;
}

const TIMEOUT_MS = 5_000;
const KNOWN = ["UP", "DOWN", "DISABLED", "UNKNOWN"];

function isHealth(value: unknown): value is HealthBody {
  const body = value as Record<string, unknown> | null;

  return (
    typeof body === "object" &&
    body !== null &&
    KNOWN.includes(String(body.status)) &&
    KNOWN.includes(String(body.database)) &&
    KNOWN.includes(String(body.authentication))
  );
}

// Asks one bridge URL. Never throws.
export async function probeHealth(baseUrl: string, timeoutMs: number = TIMEOUT_MS): Promise<HealthProbe> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const began = performance.now();
  const url = `${baseUrl}/api/health`;
  const done = (health: HealthBody | null, failure: HealthFailure | null): HealthProbe => ({
    url,
    health,
    failure,
    ms: Math.round(performance.now() - began),
  });

  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });

    if (!response.ok && response.status !== 503) {
      return done(null, { kind: "http", detail: `HTTP ${response.status}` });
    }

    let body: unknown;

    try {
      body = await response.json();
    } catch {
      return done(null, { kind: "invalid", detail: "a resposta não é JSON (talvez uma página web, não a ponte do DevLife)" });
    }

    return isHealth(body)
      ? done(body, null)
      : done(null, { kind: "invalid", detail: "a resposta não é a saúde do DevLife" });
  } catch (error) {
    return controller.signal.aborted
      ? done(null, { kind: "timeout", detail: `sem resposta em ${timeoutMs / 1000}s` })
      : done(null, {
          kind: "network",
          detail: `${error instanceof Error ? error.message : "falha de rede"} (nada responde nesse endereço, a porta não está acessível deste navegador, ou o navegador bloqueou)`,
        });
  } finally {
    window.clearTimeout(timer);
  }
}

// The health, or null when the bridge could not be reached.
export async function fetchHealth(timeoutMs: number = TIMEOUT_MS): Promise<HealthBody | null> {
  return (await probeHealth(persistenceConfig.apiUrl, timeoutMs)).health;
}
