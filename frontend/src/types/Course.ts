export type CourseStatus = "PUBLISHED" | "DRAFT";
export type LearningPathStatus = "AVAILABLE" | "COMING_SOON";

export type CourseCategory =
  | "Backend"
  | "Frontend"
  | "DevOps"
  | "Arquitetura"
  | "Banco de Dados"
  | "Mobile";

export type CourseLevel = "Iniciante" | "Intermediário" | "Avançado";

export type VideoIngestionSource = "youtube-playlist" | "local-mp4";

export interface CourseModuleItem {
  id: string;
  title: string;
  order: number;
  lessonIds: string[];
  description?: string;
}

export interface CourseVideoLesson {
  id: string;
  order: number;
  title: string;
  moduleId?: string;
  moduleTitle?: string;
  description?: string;
  source: VideoIngestionSource;
  videoUrl: string;
  videoId?: string;
  localFile?: string;
  playlistId?: string;
  authorName?: string;
  thumbnailUrl?: string;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  level?: CourseLevel;
  icon?: string;
  modulesCount: number;
  lessonsCount: number;
  isDefault?: boolean;
  status?: CourseStatus;
  learningPathStatus?: LearningPathStatus;
  progress?: number;
  nextConcept?: string;
  area?: string;
  videoSource?: VideoIngestionSource;
  youtubePlaylistUrl?: string;
  youtubePlaylistId?: string;
  authorName?: string;
  thumbnailUrl?: string;
  isCustomized?: boolean;
  deleted?: boolean;
  modules?: CourseModuleItem[];
  lessons?: CourseVideoLesson[];
}

export interface CreateCourseInput {
  id?: string;
  title: string;
  category: string;
  description: string;
  level?: CourseLevel;
  slug?: string;
  modulesCount?: number;
  lessonsCount?: number;
  videoSource?: VideoIngestionSource;
  youtubePlaylistUrl?: string;
  youtubePlaylistId?: string;
  authorName?: string;
  thumbnailUrl?: string;
  modules?: CourseModuleItem[];
  lessons?: CourseVideoLesson[];
}

export interface PortableCourseDocument {
  schema: "devlife.course.v1";
  version: 1;
  exportedAt: string;
  course: Omit<Course, "progress" | "isDefault" | "isCustomized">;
}

export interface CourseStorageIssue {
  key: string;
  message: string;
  detectedAt: string;
}