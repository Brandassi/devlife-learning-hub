import type { StorageErrorCode } from "./errors";
import type {
  BackupFile,
  MasterySection,
  NotesSection,
  PracticeSection,
  ProgressSection,
  ReviewsSection,
  SnapshotPayload,
  TimelineSection,
  XPSection,
} from "./schema";

// Is the bridge to MySQL answering, and is the database ready?
export interface StorageHealth {
  status: "ok" | "error" | "disabled";
  provider: string;
  error?: { code: StorageErrorCode; message: string; missingTables?: string[] };
}

// Where the learning data is kept. The whole persistence of the app goes
// through this contract, so nothing outside src/persistence reads or writes a
// storage directly. A load resolves to null when nothing was saved; a save
// replaces the whole section.
//
// Generated content (concepts, graph, resources...) is never stored here.
export interface StorageProvider {
  readonly name: string;

  loadProgress(): Promise<ProgressSection | null>;
  saveProgress(progress: ProgressSection): Promise<void>;

  // The dates of the lessons.
  loadTimeline(): Promise<TimelineSection | null>;
  saveTimeline(timeline: TimelineSection): Promise<void>;

  loadReviews(): Promise<ReviewsSection | null>;
  saveReviews(reviews: ReviewsSection): Promise<void>;

  // The exercise attempts (the "practice" section of a backup).
  loadExercises(): Promise<PracticeSection | null>;
  saveExercises(practice: PracticeSection): Promise<void>;

  loadXP(): Promise<XPSection | null>;
  saveXP(xp: XPSection): Promise<void>;

  // Derived data: the browser does not store it (loads null, saves nothing).
  loadMastery(): Promise<MasterySection | null>;
  saveMastery(mastery: MasterySection): Promise<void>;

  loadNotes(): Promise<NotesSection | null>;
  saveNotes(notes: NotesSection): Promise<void>;

  // Every section at once. A save is all or nothing.
  loadSnapshot(): Promise<BackupFile | null>;
  saveSnapshot(snapshot: SnapshotPayload): Promise<void>;

  health(): Promise<StorageHealth>;
}
