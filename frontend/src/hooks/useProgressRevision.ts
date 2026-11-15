import { useSyncExternalStore } from "react";
import {
  getProgressRevision,
  subscribeToProgress,
} from "../services/progressService";

function subscribe(listener: () => void): () => void {
  return subscribeToProgress(listener);
}

// Changes when lesson progress changes.
export function useProgressRevision(): number {
  return useSyncExternalStore(
    subscribe,
    getProgressRevision,
    getProgressRevision,
  );
}
