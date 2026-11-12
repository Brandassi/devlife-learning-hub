import type { SyncState } from "../../persistence/syncService";

// What a student is told about synchronization: never a database, a bridge, a
// signature or a pending write, only that DevLife is taking care of it. The
// technical state is the administrators' (the Sync Center).
//
// Returns null when there is nothing worth saying.
export function studentSyncNotice(state: SyncState): string | null {
  switch (state) {
    case "syncing":
    case "pending":
    case "connecting":
      return "Estamos sincronizando seu progresso.";
    case "offline":
    case "error":
    case "conflict":
      return "Tentaremos novamente automaticamente.";
    case "local":
    case "synced":
      return null;
  }
}
