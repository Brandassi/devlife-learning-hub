// Language-neutral data of the study timeline; the wording lives in
// components/timeline/timelineText.ts.

// What a feed item says happened. Exercises of one concept answered the same
// day are one item.
export type ActivityKind =
  | "lesson-started"
  | "lesson-completed"
  | "exercises"
  | "review";

export interface FeedItem {
  id: string;
  kind: ActivityKind;
  // The latest moment of the item (ISO 8601).
  at: string;
  conceptId: string;
  title: string;
  areaTitle: string;
  // exercises: how many were answered and how many of those were right.
  answered?: number;
  correct?: number;
  // review: how the session went.
  outcome?: "passed" | "failed";
  reviewCorrect?: number;
  reviewTotal?: number;
}

export interface FeedDay {
  // Local day, "YYYY-MM-DD".
  date: string;
  items: FeedItem[];
}

export interface DailyActivity {
  date: string;
  lessons: number;
  exercises: number;
  reviews: number;
  xp: number;
  // lessons + exercises + reviews.
  total: number;
}

export interface VelocityWindow {
  days: number;
  // Concepts that became learned in the window, and how many of them in the
  // window before it. A concept has exactly one lesson: lessons says the same
  // thing as concepts, with the time those lessons take.
  concepts: number;
  previousConcepts: number;
  lessons: number;
  lessonSeconds: number;
  // Days of the window with any study activity.
  activeDays: number;
}

export interface StudyVelocity {
  last7: VelocityWindow;
  last30: VelocityWindow;
}

export interface TimelineEntry {
  conceptId: string;
  title: string;
  areaId: string;
  areaTitle: string;
  // When the concept was completed (ISO 8601).
  at: string;
  // How many concepts were learned up to and including this one.
  cumulative: number;
}

export interface AreaEvolution {
  areaId: string;
  title: string;
  totalConcepts: number;
  learned: number;
  // Learned before dates were kept: they are in `learned`, with no date.
  undated: number;
  // Learned with a date in the last 30 days.
  last30: number;
  // Concepts learned at the end of each of the last weeks, oldest first.
  series: number[];
}

export interface StudyTimeline {
  now: string;
  totalConcepts: number;
  learnedConcepts: number;
  // Learned concepts that have no completion date.
  undatedConcepts: number;
  // Any dated event at all.
  hasActivity: boolean;
  velocity: StudyVelocity;
  daily: DailyActivity[];
  // Newest first.
  timeline: TimelineEntry[];
  areas: AreaEvolution[];
  feed: FeedDay[];
}
