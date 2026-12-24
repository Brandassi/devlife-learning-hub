// Where the learning data is kept, chosen when the app is built:
//
//   VITE_STORAGE_MODE     local (default) | mysql | hybrid | firebase
//   VITE_STORAGE_API_URL  the Java bridge to MySQL (default http://localhost:8787)
//
// local is the browser's storage alone and needs nothing else. mysql and
// hybrid need the bridge (see docs/persistence.md); when it cannot be reached
// the app keeps working on the browser's copy. firebase keeps the same working
// copy in the browser and synchronizes it with Cloud Firestore, signed in with
// Firebase Authentication (see docs/firebase.md); it never talks to the bridge.

export type StorageMode = "local" | "mysql" | "hybrid" | "firebase";

const MODES: readonly StorageMode[] = ["local", "mysql", "hybrid", "firebase"];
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

function readPersistenceConfig(
  env: Record<string, unknown> = import.meta.env,
): PersistenceConfig {
  const mode = env.VITE_STORAGE_MODE;
  const url = env.VITE_STORAGE_API_URL;
  const requested = (typeof mode === "string" ? mode : "local").trim().toLowerCase() || "local";
  const configuredApiUrl = (typeof url === "string" && url.trim() ? url.trim() : DEFAULT_API_URL).replace(/\/+$/, "");
  const browserOrigin =
    typeof window !== "undefined" && typeof window.location?.origin === "string" && window.location.origin
      ? window.location.origin.replace(/\/+$/, "")
      : null;
  const apiUrl = browserOrigin ?? configuredApiUrl;
  const known = MODES.find((mode) => mode === requested);

  return known
    ? { mode: known, apiUrl, configuredApiUrl }
    : {
        mode: "local",
        apiUrl,
        configuredApiUrl,
        warning: `VITE_STORAGE_MODE="${requested}" não é válido (use local, mysql, hybrid ou firebase); usando local.`,
      };
}

export const persistenceConfig: PersistenceConfig = readPersistenceConfig();

// Which remote, if any, the browser's copy is kept in step with.
export const isFirebaseMode = (): boolean => persistenceConfig.mode === "firebase";

// The Java bridge to MySQL is only spoken to in these modes.
export const usesJavaBridge = (): boolean => persistenceConfig.mode === "mysql" || persistenceConfig.mode === "hybrid";
