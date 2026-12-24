import { useMemo } from "react";
import { shuffledOptions } from "../utils/shuffle";
import type { PlacedOption } from "../utils/shuffle";

// The options of a question in a random order, stable while the question stays on screen. A new `round` (a retry, another
// question) shuffles again. Each option keeps its original index, which is what the answer is stored and graded by.
export function useShuffledOptions<T>(options: readonly T[], round: string | number): PlacedOption<T>[] {
  // `round` is part of what makes the order: it is read only to know when to shuffle again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => shuffledOptions(options), [options, round]);
}
