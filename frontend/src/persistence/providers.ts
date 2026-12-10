import { persistenceConfig } from "./config";
import { HybridStorageProvider } from "./HybridStorageProvider";
import { LocalStorageProvider } from "./LocalStorageProvider";
import { MySqlStorageProvider } from "./MySqlStorageProvider";
import type { StorageHealth, StorageProvider } from "./StorageProvider";

// The providers of this build, created once. The app's stores run on the
// browser's storage; the remote one exists only in the mysql, hybrid and
// firebase modes.
export const localProvider = new LocalStorageProvider();

// Cloud Firestore, loaded on first use: the Firebase SDK is not part of what a local or MySQL build runs.
const firestore = async (): Promise<StorageProvider> => new (await import("./firestore/FirestoreStorageProvider")).FirestoreStorageProvider();

const lazyFirestoreProvider: StorageProvider = {
  name: "firestore",
  loadProgress: async () => (await firestore()).loadProgress(),
  saveProgress: async (value) => (await firestore()).saveProgress(value),
  loadTimeline: async () => (await firestore()).loadTimeline(),
  saveTimeline: async (value) => (await firestore()).saveTimeline(value),
  loadReviews: async () => (await firestore()).loadReviews(),
  saveReviews: async (value) => (await firestore()).saveReviews(value),
  loadExercises: async () => (await firestore()).loadExercises(),
  saveExercises: async (value) => (await firestore()).saveExercises(value),
  loadMastery: async () => (await firestore()).loadMastery(),
  saveMastery: async (value) => (await firestore()).saveMastery(value),
  loadNotes: async () => (await firestore()).loadNotes(),
  saveNotes: async (value) => (await firestore()).saveNotes(value),
  loadSnapshot: async () => (await firestore()).loadSnapshot(),
  saveSnapshot: async (value) => (await firestore()).saveSnapshot(value),
  health: async (): Promise<StorageHealth> => (await firestore()).health(),
};

function createRemote(): StorageProvider | null {
  switch (persistenceConfig.mode) {
    case "local":
      return null;
    case "firebase":
      return lazyFirestoreProvider;
    default:
      return new MySqlStorageProvider(() => persistenceConfig.apiUrl);
  }
}

export const remoteProvider: StorageProvider | null = createRemote();

// The provider a module that persists learning data should use: the one the
// configured mode asks for. local is the default and needs nothing else.
export function getStorageProvider(): StorageProvider {
  if (remoteProvider === null) {
    return localProvider;
  }

  return persistenceConfig.mode === "mysql" ? remoteProvider : new HybridStorageProvider(localProvider, remoteProvider);
}
