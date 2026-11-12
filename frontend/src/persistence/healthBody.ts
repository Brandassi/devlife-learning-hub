// How the browser reads the bridge's GET /api/health about the learner's storage.
//
// Since Sprint 21.5 the bridge reports the platform's state per component in upper case
// ("UP", "DOWN", "DISABLED"); "sync" is the learner's storage (MySQL and its tables).
// Before that it said "ok" / "error" / "disabled" in one `status`. Both are understood:
// this module has no imports so that the contract can be tested on its own
// (scripts/healthBody.test.mjs).

export interface HealthBody {
  status?: unknown;
  sync?: unknown;
}

export type StorageState = "ok" | "disabled" | "error";

export function storageState(body: HealthBody): StorageState {
  // The component that is about the learner's storage; the overall status only when it is absent.
  const raw = body.sync ?? body.status;
  const state = typeof raw === "string" ? raw.toUpperCase() : "";

  if (state === "UP" || state === "OK") {
    return "ok";
  }

  if (state === "DISABLED") {
    return "disabled";
  }

  return "error";
}
