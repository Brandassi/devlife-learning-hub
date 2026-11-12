import { getStudyTimeline } from "../services/timelineService";
import type { StudyTimeline } from "../types/Timeline";
import { useReviewValue } from "./useReview";

function read(): StudyTimeline {
  return getStudyTimeline();
}

// The study timeline, recomputed whenever progress, practice or review change.
export function useStudyTimeline(): StudyTimeline {
  return useReviewValue(read);
}
