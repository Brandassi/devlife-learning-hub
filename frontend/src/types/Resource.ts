export interface CourseResource {
  conceptId: string;
  lessonNumber: number;
  videoTitle: string;
  duration: string;
  summary?: string;
  topics?: string[];
}
