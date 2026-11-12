import { toStorageError } from "./errors";
import type { StorageError } from "./errors";
import type { StorageHealth, StorageProvider } from "./StorageProvider";

type Loader<T> = (provider: StorageProvider) => Promise<T | null>;
type Saver<T> = (provider: StorageProvider, value: T) => Promise<void>;

// Hybrid mode: every write goes to the browser and to MySQL; a read asks MySQL
// first and falls back to the browser when MySQL fails or has nothing.
//
// The browser is the copy the app cannot do without, so its write is required:
// if it fails, the save fails. MySQL is additive: when it cannot be written,
// the failure is reported through onRemoteFailure and the save still succeeds,
// so the app keeps working with MySQL down, refusing connections, or offline.
export class HybridStorageProvider implements StorageProvider {
  readonly name = "hybrid";
  private readonly local: StorageProvider;
  private readonly remote: StorageProvider;
  private readonly onRemoteFailure: (error: StorageError | null) => void;

  constructor(
    local: StorageProvider,
    remote: StorageProvider,
    onRemoteFailure: (error: StorageError | null) => void = () => undefined,
  ) {
    this.local = local;
    this.remote = remote;
    this.onRemoteFailure = onRemoteFailure;
  }

  private async read<T>(load: Loader<T>): Promise<T | null> {
    try {
      const value = await load(this.remote);

      this.onRemoteFailure(null);

      if (value !== null) {
        return value;
      }
    } catch (error) {
      this.onRemoteFailure(toStorageError(error));
    }

    return load(this.local);
  }

  private async write<T>(save: Saver<T>, value: T): Promise<void> {
    await save(this.local, value);

    try {
      await save(this.remote, value);
      this.onRemoteFailure(null);
    } catch (error) {
      this.onRemoteFailure(toStorageError(error));
    }
  }

  loadProgress() {
    return this.read((p) => p.loadProgress());
  }

  saveProgress(progress: Parameters<StorageProvider["saveProgress"]>[0]) {
    return this.write((p, v) => p.saveProgress(v), progress);
  }

  loadTimeline() {
    return this.read((p) => p.loadTimeline());
  }

  saveTimeline(timeline: Parameters<StorageProvider["saveTimeline"]>[0]) {
    return this.write((p, v) => p.saveTimeline(v), timeline);
  }

  loadReviews() {
    return this.read((p) => p.loadReviews());
  }

  saveReviews(reviews: Parameters<StorageProvider["saveReviews"]>[0]) {
    return this.write((p, v) => p.saveReviews(v), reviews);
  }

  loadExercises() {
    return this.read((p) => p.loadExercises());
  }

  saveExercises(practice: Parameters<StorageProvider["saveExercises"]>[0]) {
    return this.write((p, v) => p.saveExercises(v), practice);
  }

  loadXP() {
    return this.read((p) => p.loadXP());
  }

  saveXP(xp: Parameters<StorageProvider["saveXP"]>[0]) {
    return this.write((p, v) => p.saveXP(v), xp);
  }

  loadMastery() {
    return this.read((p) => p.loadMastery());
  }

  saveMastery(mastery: Parameters<StorageProvider["saveMastery"]>[0]) {
    return this.write((p, v) => p.saveMastery(v), mastery);
  }

  loadNotes() {
    return this.read((p) => p.loadNotes());
  }

  saveNotes(notes: Parameters<StorageProvider["saveNotes"]>[0]) {
    return this.write((p, v) => p.saveNotes(v), notes);
  }

  loadSnapshot() {
    return this.read((p) => p.loadSnapshot());
  }

  saveSnapshot(snapshot: Parameters<StorageProvider["saveSnapshot"]>[0]) {
    return this.write((p, v) => p.saveSnapshot(v), snapshot);
  }

  // Healthy only if both are; the browser's state wins when it is the one
  // that failed, because that is the copy the app needs.
  async health(): Promise<StorageHealth> {
    const [local, remote] = await Promise.all([this.local.health(), this.remote.health()]);

    return local.status === "error"
      ? { ...local, provider: this.name }
      : { ...remote, provider: this.name };
  }
}
