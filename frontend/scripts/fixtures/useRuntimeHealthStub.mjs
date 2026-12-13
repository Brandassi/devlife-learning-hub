// Stands in for hooks/useRuntimeHealth when a page is rendered to a string: the real one reads a live store.
export function useRuntimeHealth() {
  return { connection: "connected", health: null, failure: null, url: "", retry: async () => undefined };
}
