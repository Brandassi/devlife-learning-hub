import type { ConceptStatus } from "../types/Concept";
import type { ReviewHistoryEntry } from "../types/Review";

// The schema of the backup file, and of the data every storage provider
// exchanges. Only what the learner produces is here: everything the app can
// regenerate (concepts, content, resources, areas, graph, videos, course
// metadata) is not part of it.
//
// A backup file:
//   { "version": 1, "createdAt": "...", "progress": {}, "reviews": {},
//     "practice": {}, "mastery": {}, "timeline": {}, "xp": {}, "notes": {} }
// progress, reviews, practice, mastery and timeline are required; xp and notes
// may be left out of a file (see backupValidation.ts).

export const BACKUP_VERSION = 1;

export interface ProgressRecord {
  currentTime: number;
  duration: number;
  watchedPercent: number;
  status: ConceptStatus;
}

// Where every lesson is: its progress. The dates of the lessons are the
// timeline, kept apart because a timeline is what a database stores as events.
export interface ProgressSection {
  lastConceptId: string | null;
  concepts: Record<string, ProgressRecord>;
}

export interface LessonDates {
  conceptId: string;
  startedAt?: string;
  completedAt?: string;
}

export interface TimelineSection {
  lessons: LessonDates[];
}

export interface ReviewScheduleRecord {
  lastReviewedAt: string | null;
  lastInteractionAt: string | null;
  reviewCount: number;
  successfulReviews: number;
  failedReviews: number;
  reviewScore: number;
}

export interface ReviewsSection {
  // Every review finished, by concept.
  history: Record<string, ReviewHistoryEntry[]>;
  // What the scheduler needs to plan the next one.
  schedule: Record<string, ReviewScheduleRecord>;
}

// The latest attempt of each exercise and how many attempts there were.
export interface PracticeResult {
  // Added to the file for readers of the database; the app finds it again from
  // the exercise.
  conceptId?: string;
  correct: boolean;
  attempts: number;
  score: number;
  lastAnswer: string;
  lastAttemptAt: string;
  exerciseFingerprint?: string;
}

export interface PracticeSection {
  results: Record<string, PracticeResult>;
}

export interface XPAward {
  points: number;
  exerciseFingerprint?: string;
  awardedAt?: string;
}

export interface XPSection {
  awards: Record<string, XPAward>;
}

// What the mastery model said when the backup was made. Mastery is derived from
// progress, practice and review, so a restore does not load it back: the app
// computes it again from the data that was restored.
export interface MasteryRecord {
  percentage: number;
  status: "NOT_STARTED" | "IN_PROGRESS" | "MASTERED";
  videoCompleted: boolean;
  practiceCorrect: number;
  practiceTotal: number;
  reviewPassed: number;
  reviewTotal: number;
  xpEarned: number;
  xpAvailable: number;
}

export interface MasterySection {
  snapshotAt: string;
  concepts: Record<string, MasteryRecord>;
}

// Personal notes cannot be regenerated, so they are backed up too.
export interface NotesSection {
  concepts: Record<string, string>;
}

export interface BackupFile {
  version: typeof BACKUP_VERSION;
  createdAt: string;
  progress: ProgressSection;
  reviews: ReviewsSection;
  practice: PracticeSection;
  mastery: MasterySection;
  timeline: TimelineSection;
  xp: XPSection;
  notes: NotesSection;
}

// What is saved when a snapshot is written: a backup whose mastery may be left
// out (the database then keeps the mastery it has).
export type SnapshotPayload = Omit<BackupFile, "mastery"> & { mastery?: MasterySection };

// What a backup holds, counted: shown before it is restored.
export interface BackupSummary {
  conceptsCompleted: number;
  reviewRecords: number;
  exerciseRecords: number;
  timelineEntries: number;
  masteryRecords: number;
  xpAwards: number;
  notes: number;
}
