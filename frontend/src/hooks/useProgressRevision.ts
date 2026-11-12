import { useSyncExternalStore } from "react";
import {
  getProgressRevision,
  subscribeToProgress,
} from "../services/progressService";
import { getReviewRevision, subscribeToReview } from "../services/reviewService";

function subscribe(listener: () => void): () => void {
  const unsubscribeProgress = subscribeToProgress(listener);
  const unsubscribeReview = subscribeToReview(listener);

  return () => {
    unsubscribeProgress();
    unsubscribeReview();
  };
}

// Both counters only grow, so their sum changes whenever either does.
function getLearningRevision(): number {
  return getProgressRevision() + getReviewRevision();
}

// Changes when the progress (video) or the review state changes.
export function useProgressRevision(): number {
  return useSyncExternalStore(
    subscribe,
    getLearningRevision,
    getLearningRevision,
  );
}
