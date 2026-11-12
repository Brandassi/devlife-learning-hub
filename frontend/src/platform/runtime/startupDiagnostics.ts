import { persistenceConfig } from "../../persistence/config";
import { describeOwnership, readStorageState, STORAGE_VERSION } from "../ownership/localOwnership";
import type { StorageMigration } from "../ownership/localOwnership";
import { lastApiResolution } from "./apiUrl";

// What DevLife tells the browser's console while it starts, so that "unavailable" never has to
// be guessed at: where the page runs, whose data the browser holds, what generation of storage it
// has, whether and why the bridge answers, how the synchronization is, and which URL the browser
// is using for the API. Printed at start-up and again when something changes; call
// window.devlifeDiagnostics() at any time to see it again.

interface Pieces {
  signedInAs: string | null;
  // What binding the browser's data to the signed-in user did.
  binding: string | null;
  migration: StorageMigration | null;
  health: string;
  sync: () => string;
}

const pieces: Pieces = {
  signedInAs: null,
  binding: null,
  migration: null,
  health: "not checked yet",
  sync: () => "not started (nobody signed in: the synchronization runs only for a signed-in user)",
};

function storageLine(): string {
  const state = readStorageState();
  const migrated = pieces.migration?.actions.length ? ` | migrated at start-up: ${pieces.migration.actions.join("; ")}` : "";

  return `${state.version === null ? "no marker" : `v${state.version}`} (current v${STORAGE_VERSION}) | generation: ${state.generation}${
    state.migratedFrom !== null ? ` (migrated from v${state.migratedFrom})` : ""
  }${migrated}`;
}

function apiLine(): string {
  const resolution = lastApiResolution();

  if (resolution === null) {
    return `${persistenceConfig.apiUrl} (not resolved yet)`;
  }

  const how = {
    configured: "as configured",
    "same-origin": `this page's own origin, through the dev server's /api proxy; ${resolution.configured} is not reachable from this browser`,
    unresolved: `NOT reachable: neither ${resolution.configured} nor this page's origin answered`,
  }[resolution.via];

  return `${resolution.resolved} (${how})`;
}

export function snapshotDiagnostics(): Record<string, string> {
  return {
    "Current Origin": window.location.origin,
    "Ownership State": `${describeOwnership(window.localStorage, pieces.signedInAs)}${pieces.binding ? ` | ${pieces.binding}` : ""}`,
    "Storage Version": storageLine(),
    "Health State": pieces.health,
    "Sync State": pieces.sync(),
    "API URL": apiLine(),
  };
}

export function printStartupDiagnostics(reason: string): void {
  try {
    const lines = Object.entries(snapshotDiagnostics()).map(([name, value]) => `  ${name.padEnd(16)} ${value}`);

    console.info(`[devlife] startup diagnostics (${reason})\n${lines.join("\n")}`);
  } catch {
    // Diagnostics are a help, never a dependency.
  }
}

export function updateDiagnostics(patch: Partial<Pieces>, reason?: string): void {
  Object.assign(pieces, patch);

  if (reason !== undefined) {
    printStartupDiagnostics(reason);
  }
}

declare global {
  interface Window {
    devlifeDiagnostics?: () => Record<string, string>;
  }
}

export function installDiagnosticsHelper(): void {
  window.devlifeDiagnostics = () => {
    printStartupDiagnostics("requested");

    return snapshotDiagnostics();
  };
}
