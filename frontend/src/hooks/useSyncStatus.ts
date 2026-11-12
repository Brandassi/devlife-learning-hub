import { useSyncExternalStore } from "react";
import { getSyncStatus, subscribeToSync } from "../persistence/syncService";
import type { SyncStatus } from "../persistence/syncService";

// Where the data is kept and whether MySQL is keeping up.
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeToSync, getSyncStatus);
}
