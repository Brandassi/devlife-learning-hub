import { persistenceConfig } from "./config";
import { HybridStorageProvider } from "./HybridStorageProvider";
import { LocalStorageProvider } from "./LocalStorageProvider";
import { MySqlStorageProvider } from "./MySqlStorageProvider";
import type { StorageProvider } from "./StorageProvider";

// The providers of this build, created once. The app's stores run on the
// browser's storage; the remote one exists only in the mysql and hybrid modes.
export const localProvider = new LocalStorageProvider();

export const remoteProvider: MySqlStorageProvider | null =
  persistenceConfig.mode === "local" ? null : new MySqlStorageProvider(() => persistenceConfig.apiUrl);

// The provider a module that persists learning data should use: the one the
// configured mode asks for. local is the default and needs nothing else.
export function getStorageProvider(): StorageProvider {
  if (remoteProvider === null) {
    return localProvider;
  }

  return persistenceConfig.mode === "hybrid"
    ? new HybridStorageProvider(localProvider, remoteProvider)
    : remoteProvider;
}
