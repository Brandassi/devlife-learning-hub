export type CourseStatus = "PUBLISHED" | "DRAFT";

export type CourseCategory =
  | "Backend"
  | "Frontend"
  | "DevOps"
  | "Arquitetura"
  | "Banco de Dados"
  | "Mobile";

export type CourseLevel = "Iniciante" | "Intermediário" | "Avançado";

export type VideoIngestionSource = "youtube-playlist" | "local-mp4";

export interface CourseVideoLesson {
  id: string;
  order: number;
  title: string;
  source: VideoIngestionSource;
  videoUrl: string;
  localFile?: string;
  playlistId?: string;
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
  progress?: number;
  nextConcept?: string;
  area?: string;
  videoSource?: VideoIngestionSource;
  youtubePlaylistUrl?: string;
  youtubePlaylistId?: string;
  lessons?: CourseVideoLesson[];
}

export interface CreateCourseInput {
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
  lessons?: CourseVideoLesson[];
}