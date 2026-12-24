import { doc, getDoc } from "firebase/firestore";
import { getFirebase } from "../../platform/firebase/firebaseApp";
import { toStorageError } from "../errors";
import type { StorageHealth, StorageProvider } from "../StorageProvider";
import { sanitizeMastery, sanitizeNotes, sanitizePractice, sanitizeProgress, sanitizeReviews, sanitizeTimeline } from "../sanitize";
import type {
  BackupFile,
  MasterySection,
  NotesSection,
  PracticeSection,
  ProgressSection,
  ReviewsSection,
  SnapshotPayload,
  TimelineSection,
} from "../schema";
import { emptySnapshot, isEmptySnapshot } from "../snapshot";
import { explodeSnapshot, recordId, withRecords } from "../syncRecords";
import type { SyncOperation } from "../syncClient";
import { REPLACE } from "./mergeRules";
import { firestoreSyncClient, toSyncError } from "./firestoreSyncClient";

// Cloud Firestore as the "remote" of the app's StorageProvider contract: the snapshot of the learner assembled from
// the user's records, and an explicit replacement (a restore) written as records. The everyday sync does not go
// through here: the engine talks to firestoreSyncClient record by record.

const PERSONAL_SECTIONS = ["progress", "timeline", "reviews", "practice", "notes"] as const;

type SectionName = (typeof PERSONAL_SECTIONS)[number];

let sequence = 0;

const opId = (kind: string): string => {
  sequence += 1;

  return `${kind}-${Date.now().toString(36)}-${sequence}-${Math.random().toString(36).slice(2, 8)}`;
};

export class FirestoreStorageProvider implements StorageProvider {
  readonly name = "firestore";

  // Every live record as a snapshot; null when the account has no data yet.
  async loadSnapshot(): Promise<BackupFile | null> {
    const { records } = await firestoreSyncClient.snapshot();
    const changes = new Map<string, unknown>();

    for (const record of records) {
      if (record.section !== "mastery") {
        changes.set(recordId(record.section, record.key), record.value);
      }
    }

    const base = emptySnapshot();
    const built = withRecords(null, changes, base);
    const snapshot: BackupFile = { ...built, mastery: base.mastery, createdAt: new Date().toISOString() };

    return isEmptySnapshot(snapshot) ? null : snapshot;
  }

  // An explicit replacement: the account's sections become exactly what was sent (a restored backup). The merge rules
  // do not apply (baseVersion REPLACE); records that are not in the snapshot are deleted.
  async saveSnapshot(snapshot: SnapshotPayload): Promise<void> {
    await this.replace(snapshot, PERSONAL_SECTIONS);
  }

  private async replace(snapshot: SnapshotPayload, sections: readonly SectionName[]): Promise<void> {
    const wanted = explodeSnapshot({ ...emptySnapshot(), ...snapshot, mastery: emptySnapshot().mastery });
    const current = await firestoreSyncClient.snapshot();
    const ops: SyncOperation[] = [];

    for (const record of wanted.values()) {
      if ((sections as readonly string[]).includes(record.section)) {
        ops.push({ opId: opId("replace"), section: record.section, key: record.key, kind: "UPSERT", baseVersion: REPLACE, value: record.value });
      }
    }

    for (const record of current.records) {
      const id = recordId(record.section, record.key);

      if ((sections as readonly string[]).includes(record.section) && !wanted.has(id)) {
        ops.push({ opId: opId("remove"), section: record.section, key: record.key, kind: "DELETE", baseVersion: REPLACE });
      }
    }

    if (ops.length === 0) {
      return;
    }

    const answer = await firestoreSyncClient.push({ since: -1, epoch: null, queueDepth: 0, state: "restore", ops });
    const rejected = answer.results.find((result) => result.status === "REJECTED");

    if (rejected) {
      throw toStorageError(new Error(`O Firestore recusou o registro ${rejected.section}/${rejected.key}: ${rejected.error ?? "dados inválidos"}`));
    }
  }

  private async section<T>(read: (snapshot: BackupFile) => T): Promise<T | null> {
    const snapshot = await this.loadSnapshot();

    return snapshot === null ? null : read(snapshot);
  }

  private saveSection(name: SectionName, patch: Partial<SnapshotPayload>): Promise<void> {
    return this.replace({ ...emptySnapshot(), ...patch }, [name]);
  }

  loadProgress(): Promise<ProgressSection | null> {
    return this.section((snapshot) => sanitizeProgress(snapshot.progress).value);
  }

  saveProgress(progress: ProgressSection): Promise<void> {
    return this.saveSection("progress", { progress });
  }

  loadTimeline(): Promise<TimelineSection | null> {
    return this.section((snapshot) => sanitizeTimeline(snapshot.timeline).value);
  }

  saveTimeline(timeline: TimelineSection): Promise<void> {
    return this.saveSection("timeline", { timeline });
  }

  loadReviews(): Promise<ReviewsSection | null> {
    return this.section((snapshot) => sanitizeReviews(snapshot.reviews).value);
  }

  saveReviews(reviews: ReviewsSection): Promise<void> {
    return this.saveSection("reviews", { reviews });
  }

  loadExercises(): Promise<PracticeSection | null> {
    return this.section((snapshot) => sanitizePractice(snapshot.practice).value);
  }

  saveExercises(practice: PracticeSection): Promise<void> {
    return this.saveSection("practice", { practice });
  }

  // Derived data: nothing is stored.
  async loadMastery(): Promise<MasterySection | null> {
    return null;
  }

  async saveMastery(mastery: MasterySection): Promise<void> {
    void sanitizeMastery(mastery);
  }

  loadNotes(): Promise<NotesSection | null> {
    return this.section((snapshot) => sanitizeNotes(snapshot.notes).value);
  }

  saveNotes(notes: NotesSection): Promise<void> {
    return this.saveSection("notes", { notes });
  }

  async health(): Promise<StorageHealth> {
    try {
      const { db, auth } = getFirebase();
      const uid = auth.currentUser?.uid;

      if (!uid) {
        return { status: "error", provider: this.name, error: { code: "UNAUTHENTICATED", message: "Ninguém entrou." } };
      }

      // A read of the account's own profile: it fails when the store is unreachable or the rules turn the account down.
      await getDoc(doc(db, "users", uid));

      return { status: "ok", provider: this.name };
    } catch (error) {
      const failure = toSyncError(error);

      return { status: "error", provider: this.name, error: { code: failure.code, message: failure.message } };
    }
  }
}
