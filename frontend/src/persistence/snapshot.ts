import { BACKUP_VERSION } from "./schema";
import type { BackupFile } from "./schema";

// Has the learner produced anything yet? A snapshot of nothing is what both
// storages answer for a learner who never studied: providers read that as
// "no data saved" (null), which is what lets the app tell an empty database
// from one that has progress.
export function isEmptySnapshot(snapshot: BackupFile): boolean {
  return (
    Object.keys(snapshot.progress.concepts).length === 0 &&
    snapshot.timeline.lessons.length === 0 &&
    Object.keys(snapshot.reviews.schedule).length === 0 &&
    Object.keys(snapshot.practice.results).length === 0 &&
    Object.keys(snapshot.xp.awards).length === 0 &&
    Object.keys(snapshot.notes.concepts).length === 0
  );
}

export function emptySnapshot(): BackupFile {
  const now = new Date().toISOString();

  return {
    version: BACKUP_VERSION,
    createdAt: now,
    progress: { lastConceptId: null, concepts: {} },
    timeline: { lessons: [] },
    reviews: { history: {}, schedule: {} },
    practice: { results: {} },
    xp: { awards: {} },
    notes: { concepts: {} },
    mastery: { snapshotAt: now, concepts: {} },
  };
}
