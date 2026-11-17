// Where the learning data is kept, chosen when the app is built:
//
//   VITE_STORAGE_MODE     local (default) | mysql | hybrid
//   VITE_STORAGE_API_URL  the Java bridge to MySQL (default http://localhost:8787)
//
// local is the browser's storage alone and needs nothing else. mysql and
// hybrid need the bridge (see docs/persistence.md); when it cannot be reached
// the app keeps working on the browser's copy.

export type StorageMode = "local" | "mysql" | "hybrid";

const MODES: readonly StorageMode[] = ["local", "mysql", "hybrid"];
const DEFAULT_API_URL = "http://localhost:8787";

export interface PersistenceConfig {
  mode: StorageMode;
  // Where the browser talks to the bridge. Starts as the configured URL; platform/runtime/apiUrl.ts may
  // switch it to this page's own origin (the dev server proxies /api to the bridge) when the configured
  // one cannot be reached from this browser.
  apiUrl: string;
  // What was configured, as it was.
  configuredApiUrl: string;
  // Set when the configured mode is not one the app knows.
  warning?: string;
}

function isRemoteTunnelOrigin(): boolean {
  if (typeof window === "undefined" || !window.location) {
    return false;
  }
  const host = window.location.hostname;
  return Boolean(host) && host !== "localhost" && host !== "127.0.0.1";
}

function readPersistenceConfig(
  env: Record<string, unknown> = import.meta.env,
): PersistenceConfig {
  const mode = env.VITE_STORAGE_MODE;
  const url = env.VITE_STORAGE_API_URL;
  const requested = (typeof mode === "string" ? mode : "local").trim().toLowerCase() || "local";
  const configuredApiUrl = (typeof url === "string" && url.trim() ? url.trim() : DEFAULT_API_URL).replace(/\/+$/, "");
  const apiUrl = isRemoteTunnelOrigin()
    ? (window.location.origin ?? configuredApiUrl).replace(/\/+$/, "")
    : configuredApiUrl;
  const known = MODES.find((mode) => mode === requested);

  return known
    ? { mode: known, apiUrl, configuredApiUrl }
    : {
        mode: "local",
        apiUrl,
        configuredApiUrl,
        warning: `VITE_STORAGE_MODE="${requested}" não é válido (use local, mysql ou hybrid); usando local.`,
      };
}

export const persistenceConfig: PersistenceConfig = readPersistenceConfig();
