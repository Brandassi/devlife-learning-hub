import { useSyncExternalStore } from "react";
import {
  getActiveCourse,
  getActiveCourseId,
  getCourseById,
  subscribeActiveCourse,
} from "../services/courseService";

export function useActiveCourse() {
  const courseId = useSyncExternalStore(
    subscribeActiveCourse,
    getActiveCourseId,
    getActiveCourseId,
  );

  return getCourseById(courseId) ?? getActiveCourse();
}
