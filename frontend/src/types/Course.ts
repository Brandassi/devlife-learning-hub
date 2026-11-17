export type CourseStatus = "PUBLISHED" | "DRAFT";

export interface Course {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  icon?: string;
  modulesCount: number;
  lessonsCount: number;
  isDefault?: boolean;
  status?: CourseStatus;
  progress?: number;
  nextConcept?: string;
  area?: string;
}