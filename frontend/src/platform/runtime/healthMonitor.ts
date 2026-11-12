import { persistenceConfig } from "../../persistence/config";
import { getAuthState, revalidateSession } from "../auth/sessionService";
import { notify } from "../notifications/notify";
import { resolveApiUrl } from "./apiUrl";
import { probeHealth } from "./healthClient";
import type { HealthBody, HealthFailure, HealthProbe } from "./healthClient";
import { updateDiagnostics } from "./startupDiagnostics";

// The health poller. Asks GET /api/health every 30 seconds (every 5 while the
// server is out of reach, so the way back is noticed quickly) and turns what
// changes into the runtime toasts. Anyone may be told the server was lost or is
// back; the technical news (database, authentication, ready) is for administrators.
//
// When the bridge cannot be reached it also asks whether it can be reached another way
// (this page's own origin: resolveApiUrl), and it never stops: whatever goes wrong in one
// round, the next one is scheduled. It never signs anybody out; when the server comes back it
// asks the server whether the session still stands (revalidateSession).

const STEADY_MS = 30_000;
const RECONNECT_MS = 5_000;

export type Connection = "unknown" | "connected" | "disconnected";

export interface RuntimeState {
  connection: Connection;
  // The last health the server gave; kept while it is out of reach.
  health: HealthBody | null;
  // Why the last attempt failed, while it did.
  failure: HealthFailure | null;
  // The URL the last attempt used.
  url: string;
}

let state: RuntimeState = { connection: "unknown", health: null, failure: null, url: persistenceConfig.apiUrl };
const listeners = new Set<() => void>();
let timer: number | null = null;
let running = false;
let announcedReady = false;
let checking: Promise<void> | null = null;
let lastLabel = "";

export function getRuntimeState(): RuntimeState {
  return state;
}

export function subscribeToRuntime(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function set(next: RuntimeState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function isAdministrator(): boolean {
  const auth = getAuthState();

  return auth.status === "authenticated" && auth.session.user.role === "ADMIN";
}

// What changed between two answers, as toasts.
function announce(before: RuntimeState, health: HealthBody | null): void {
  const admin = isAdministrator();

  if (health === null) {
    if (before.connection !== "disconnected") {
      notify.backendDisconnected();
    }

    return;
  }

  if (before.connection === "disconnected") {
    notify.backendConnected();
    // The session survived the outage; ask the server, quietly, whether it still stands.
    void revalidateSession();
  }

  if (!admin) {
    return;
  }

  const previous = before.health;

  if (previous?.database !== "DOWN" && health.database === "DOWN") {
    notify.databaseUnavailable();
  } else if (previous?.database === "DOWN" && health.database === "UP") {
    notify.databaseReconnected();
  }

  if (previous?.authentication === "DOWN" && health.authentication === "UP") {
    notify.authenticationRecovered();
  }

  if (!announcedReady && health.status === "UP") {
    announcedReady = true;
    notify.runtimeReady();
  }
}

// "UP (database UP, ...) in 12 ms" or "UNREACHABLE: network: Failed to fetch ... [url]".
export function describeProbe(probe: HealthProbe): string {
  if (probe.health) {
    const h = probe.health;

    return `${h.status} (database ${h.database}, authentication ${h.authentication}, sync ${h.sync}, devices ${h.deviceRegistry}) in ${probe.ms} ms [${probe.url}]`;
  }

  return `UNREACHABLE: ${probe.failure?.kind ?? "unknown"}: ${probe.failure?.detail ?? "no answer"} [${probe.url}]`;
}

async function look(): Promise<HealthProbe> {
  const probe = await probeHealth(persistenceConfig.apiUrl);

  if (probe.health !== null) {
    return probe;
  }

  // Not reachable here: is there another way in (this page's own origin)?
  const resolution = await resolveApiUrl();

  return resolution.probes.find((candidate) => candidate.health !== null) ?? probe;
}

export function checkHealthNow(): Promise<void> {
  if (checking) {
    return checking;
  }

  checking = (async () => {
    const probe = await look();
    const before = state;

    try {
      announce(before, probe.health);
    } catch (error) {
      console.error("[devlife] health toast failed:", error);
    }

    set({
      connection: probe.health ? "connected" : "disconnected",
      health: probe.health ?? before.health,
      failure: probe.failure,
      url: probe.url,
    });

    const label = describeProbe(probe);

    // The console hears about it when the answer changes, not every 30 seconds.
    if (label.split(" in ")[0] !== lastLabel) {
      lastLabel = label.split(" in ")[0];
      updateDiagnostics({ health: label }, "health changed");
    } else {
      updateDiagnostics({ health: label });
    }
  })()
    .catch((error: unknown) => {
      console.error("[devlife] health check failed:", error);
    })
    .finally(() => {
      checking = null;
    });

  return checking;
}

function schedule(): void {
  if (!running) {
    return;
  }

  timer = window.setTimeout(async () => {
    try {
      await checkHealthNow();
    } finally {
      schedule();
    }
  }, state.connection === "disconnected" || state.health?.status === "DOWN" ? RECONNECT_MS : STEADY_MS);
}

export function startHealthMonitor(): void {
  if (running) {
    return;
  }

  running = true;
  void checkHealthNow().finally(schedule);

  // Coming back to the tab, or the network coming back, is the moment to look.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void checkHealthNow();
    }
  });
  window.addEventListener("online", () => void checkHealthNow());
}

export function stopHealthMonitor(): void {
  running = false;

  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
}
