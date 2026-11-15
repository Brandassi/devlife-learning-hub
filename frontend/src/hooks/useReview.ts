import { useMemo } from "react";
import { useProgressRevision } from "./useProgressRevision";

// Reads review data (queue, analytics, a concept's review...) and recomputes it
// whenever progress or review change. Pass a stable function.
export function useReviewValue<T>(read: () => T): T {
  const revision = useProgressRevision();

  // The revision is what invalidates the value.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => read(), [read, revision]);
}
