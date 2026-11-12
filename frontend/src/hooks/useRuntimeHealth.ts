import { useCallback, useSyncExternalStore } from "react";
import { checkHealthNow, getRuntimeState, subscribeToRuntime } from "../platform/runtime/healthMonitor";
import type { RuntimeState } from "../platform/runtime/healthMonitor";

// What the health poller knows: whether the server answers, what it said, and why not when it does not.
export function useRuntimeHealth(): RuntimeState & { retry: () => Promise<void> } {
  const state = useSyncExternalStore(subscribeToRuntime, getRuntimeState);
  const retry = useCallback(() => checkHealthNow(), []);

  return { ...state, retry };
}
