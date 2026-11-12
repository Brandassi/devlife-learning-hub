import { useSyncExternalStore } from "react";
import {
  getVideoProgress,
  subscribeToVideoProgress,
} from "../services/progressService";
import type { VideoProgress } from "../types/Progress";

// Live watching progress of one concept; null until its video was started.
export function useVideoProgress(conceptId: string): VideoProgress | null {
  return useSyncExternalStore(
    (listener) => subscribeToVideoProgress(conceptId, listener),
    () => getVideoProgress(conceptId),
    () => null,
  );
}
