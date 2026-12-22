import { useSyncExternalStore } from "react";
import {
  getActiveCourseRevision,
  getActiveCourse,
  subscribeActiveCourse,
} from "../services/courseService";

export function useActiveCourse() {
  useSyncExternalStore(
    subscribeActiveCourse,
    getActiveCourseRevision,
    getActiveCourseRevision,
  );

  return getActiveCourse();
}
