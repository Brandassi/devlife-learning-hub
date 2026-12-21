import { useSyncExternalStore } from "react";
import {
  getGuidedSession,
  subscribeToGuidedSession,
} from "../services/guidedSessionState";
import type { GuidedSession } from "../types/GuidedSession";

// The guided session in progress (or just finished); null when there is none.
export function useGuidedSession(): GuidedSession | null {
  return useSyncExternalStore(subscribeToGuidedSession, getGuidedSession, () => null);
}
