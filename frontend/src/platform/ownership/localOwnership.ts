import type { User } from "../identity/identity";

// Every piece of learning data belongs to a user, in the browser too (Sprint 22).
//
// The server keeps each user's data apart (user_id on every row). The browser's
// storage is one place per origin, and the app's stores read fixed keys from it, so
// two people on the same browser would read and, through the synchronization, write
// each other's data. This closes that: the browser remembers whose learning data its
// keys hold (devlife.owner.v1), and when somebody else signs in, the previous
// owner's keys are MOVED aside (devlife.stash.<owner>.<key>), never deleted, and
// their own are moved back. Nothing is ever lost, and a person always finds their
// data again where they left it.
//
// Data that predates this (no owner recorded) is the data of the bootstrap
// administrator, as in the database migration: the administrator who was created by
// nobody claims it; anybody else starts clean and the data waits in the "legacy" stash
// for the administrator.
//
// Runs once per page load, before the stores, the synchronization or the app load.

const OWNER_KEY = "devlife.owner.v1";
const BINDING_PENDING_KEY = "devlife.binding.pending.v1";
const STASH_PREFIX = "devlife.stash.";
const LEGACY = "legacy";
// The id the browser's learner always had in the local mode (identity.LOCAL_USER_ID): the data nobody claimed is theirs.
const LOCAL_LEARNER = "local";

// What stays put whoever is signed in: the credential (its own lifecycle), this
// browser's device registry (a browser fact), one-shot messages, the graph's
// layout cache (about the generated content, not the learner) and the look of the app.
const SHARED_PREFIXES = [
  "devlife.auth.token",
  // Who is signed in, in the local mode: the same kind of credential.
  "devlife.auth.local-session",
  // Browser-wide local account catalog, password overrides, lockout and recovery cooldown (never stashed per learner).
  "devlife.auth.local-accounts",
  "devlife.auth.local-overrides",
  "devlife.auth.lockout",
  "devlife.auth.recovery-cooldown",
  // The last profile Firebase Authentication gave this browser (to start offline); it follows the account, not the data.
  "devlife.auth.firebase-profile",
  // Cross-tab logout broadcast marker (browser-level auth coordination, never learner data).
  "devlife.auth.logout",
  "devlife.devices.",
  "devlife.flash.",
  "devlife.graph.",
  // How the app looks (the theme preview): a preference of this browser, not of whoever is signed in.
  "devlife.theme.",
  // Whether the sidebar is folded: the same kind of browser preference.
  "devlife.sidebar.",
  // This module's own bookkeeping: the owner, the storage version and what is set aside.
  OWNER_KEY,
  BINDING_PENDING_KEY,
  "devlife.storage.",
  STASH_PREFIX,
];

// Learning data: everything the app keeps in localStorage on the learner's behalf
// (every "devlife.*" key that is not shared; notes use their own prefix).
function isPersonal(key: string): boolean {
  if (key.startsWith("notes:")) {
    return true;
  }

  return key.startsWith("devlife.") && !SHARED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export interface OwnershipOutcome {
  // "same": the data was already this user's. "claimed": legacy data became this user's.
  // "switched": another owner's data was set aside. "fresh": nothing to bind.
  result: "same" | "claimed" | "switched" | "fresh" | "failed";
  previousOwner: string | null;
}

function personalKeys(storage: Storage): string[] {
  const keys: string[] = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);

    if (key !== null && isPersonal(key)) {
      keys.push(key);
    }
  }

  return keys;
}

export function getLocalDataOwner(storage: Storage = window.localStorage): string | null {
  try {
    return storage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

interface BindingJournal {
  version: 1;
  from: string | null;
  to: string;
  source: string;
  current: string[];
  own: string[];
  phase: "stash" | "restore";
}

function readJournal(raw: string): BindingJournal {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) throw new Error("Registro de troca inválido.");
  const journal = parsed as Partial<BindingJournal>;
  const prefix = `${STASH_PREFIX}${journal.source}.`;
  if (
    journal.version !== 1 || (journal.from !== null && typeof journal.from !== "string") ||
    typeof journal.to !== "string" || !journal.to || journal.from === journal.to || typeof journal.source !== "string" ||
    (journal.source !== journal.to && journal.source !== LEGACY) ||
    (journal.phase !== "stash" && journal.phase !== "restore") ||
    !Array.isArray(journal.current) || !journal.current.every((key) => typeof key === "string" && isPersonal(key)) ||
    !Array.isArray(journal.own) || !journal.own.every((key) => typeof key === "string" && key.startsWith(prefix) && isPersonal(key.slice(prefix.length)))
  ) throw new Error("Registro de troca inválido.");
  return journal as BindingJournal;
}

// Copies every key before removing any originals. Existing copies must agree so
// a retry cannot overwrite a different value after an interrupted switch.
function move(storage: Storage, keys: string[], to: (key: string) => string): void {
  for (const key of keys) {
    const value = storage.getItem(key);
    const destination = to(key);
    const existing = storage.getItem(destination);
    if (value === null) {
      if (existing === null) throw new Error("Dados ausentes durante a troca de conta.");
    } else if (existing !== null && existing !== value) {
      throw new Error("Dados conflitantes durante a troca de conta.");
    } else if (existing === null) {
      storage.setItem(destination, value);
    }
  }
  keys.forEach((key) => storage.removeItem(key));
}

function stashedKeys(storage: Storage, owner: string): string[] {
  const prefix = `${STASH_PREFIX}${owner}.`;
  const keys: string[] = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);

    if (key !== null && key.startsWith(prefix)) {
      keys.push(key);
    }
  }

  return keys;
}

function resumeBinding(storage: Storage, journal: BindingJournal): void {
  const owner = storage.getItem(OWNER_KEY);
  if (owner !== journal.from && owner !== journal.to) throw new Error("Dono dos dados mudou durante a troca.");
  if (journal.phase === "stash" && owner !== journal.from) throw new Error("Dono dos dados mudou durante a troca.");

  if (journal.phase === "stash") {
    const from = journal.from ?? LEGACY;
    move(storage, journal.current, (key) => `${STASH_PREFIX}${from}.${key}`);
    journal.phase = "restore";
    storage.setItem(BINDING_PENDING_KEY, JSON.stringify(journal));
  }

  const prefix = `${STASH_PREFIX}${journal.source}.`;
  move(storage, journal.own, (key) => key.slice(prefix.length));
  storage.setItem(OWNER_KEY, journal.to);
  storage.removeItem(BINDING_PENDING_KEY);
}

// The bootstrap administrator: the administrator nobody created.
export function isBootstrapAdministrator(user: Pick<User, "role" | "createdBy">): boolean {
  return user.role === "ADMIN" && user.createdBy === null;
}

export function bindLocalDataToUser(
  user: Pick<User, "id" | "role" | "createdBy">,
  storage: Storage = window.localStorage,
): OwnershipOutcome {
  try {
    const pending = storage.getItem(BINDING_PENDING_KEY);
    if (pending !== null) {
      resumeBinding(storage, readJournal(pending));
    }
    const owner = storage.getItem(OWNER_KEY);

    if (owner === user.id) {
      return { result: "same", previousOwner: owner };
    }

    const current = personalKeys(storage);

    // Data with no recorded owner is the bootstrap administrator's (or, in the local mode, the local learner's): they keep it where it is.
    if (owner === null && (isBootstrapAdministrator(user) || user.id === LOCAL_LEARNER)) {
      storage.setItem(OWNER_KEY, user.id);

      return { result: current.length > 0 ? "claimed" : "fresh", previousOwner: null };
    }

    // And bring back this user's own, if they were here before; the bootstrap administrator
    // also gets back the legacy data that waited for them.
    let own = stashedKeys(storage, user.id);
    let source: string = user.id;

    if (own.length === 0 && (isBootstrapAdministrator(user) || user.id === LOCAL_LEARNER)) {
      own = stashedKeys(storage, LEGACY);
      source = LEGACY;
    }

    const journal: BindingJournal = { version: 1, from: owner, to: user.id, source, current, own, phase: "stash" };
    const serialized = JSON.stringify(journal);
    readJournal(serialized);
    storage.setItem(BINDING_PENDING_KEY, serialized);
    resumeBinding(storage, journal);

    return { result: current.length > 0 || own.length > 0 ? "switched" : "fresh", previousOwner: owner };
  } catch (error) {
    console.error("[devlife] Could not bind the browser's learning data to the user:", error);

    return { result: "failed", previousOwner: null };
  }
}

// Two tabs share one storage. If another tab signs somebody else in, the keys of this
// tab's user have just been set aside, so this tab must not keep writing to them: it
// reloads, and starts again as whoever the browser now belongs to.
export function watchLocalOwner(userId: string): void {
  window.addEventListener("storage", (event) => {
    if (event.key === OWNER_KEY && event.newValue !== null && event.newValue !== userId) {
      window.location.reload();
    }
  });
}

// Storage version -------------------------------------------------------------------------------
//
// What generation of DevLife wrote this browser's storage, and bringing it up to date by itself,
// so nobody ever has to clear it by hand.
//
//   fresh     nothing of DevLife's learning data in it
//   legacy    learning data and no marker: Sprint 21.5 and earlier, which had no owner. Its data is the
//             bootstrap administrator's; bindLocalDataToUser gives it to them when they sign in
//             (anybody else starts clean and the data waits in the "legacy" stash)
//   current   marked with this version (or, from Sprint 22 before the marker existed, with an owner)
//
// Migrating only ever stamps the marker and drops what DevLife itself can rebuild (a sync record
// it cannot read: the next sync simply compares both sides again). It never touches the learner's
// own data.

export const STORAGE_VERSION = 2;
const VERSION_KEY = "devlife.storage.v1";
const SYNC_META_KEY = "devlife.sync.v1";

export type StorageGeneration = "fresh" | "legacy" | "current";

export interface StorageState {
  // The version in the marker, or null when there is none.
  version: number | null;
  generation: StorageGeneration;
  migratedFrom: number | null;
}

function markerOf(storage: Storage): { version: number; migratedFrom: number | null } | null {
  try {
    const parsed: { version?: unknown; migratedFrom?: unknown } | null = JSON.parse(storage.getItem(VERSION_KEY) ?? "null");

    if (parsed !== null && typeof parsed.version === "number") {
      return { version: parsed.version, migratedFrom: typeof parsed.migratedFrom === "number" ? parsed.migratedFrom : null };
    }
  } catch {
    // An unreadable marker is no marker.
  }

  return null;
}

export function readStorageState(storage: Storage = window.localStorage): StorageState {
  const marker = markerOf(storage);

  if (marker !== null && marker.version >= STORAGE_VERSION) {
    return { version: marker.version, generation: "current", migratedFrom: marker.migratedFrom };
  }

  if (storage.getItem(OWNER_KEY) !== null) {
    return { version: marker?.version ?? null, generation: "current", migratedFrom: marker?.migratedFrom ?? null };
  }

  return { version: marker?.version ?? null, generation: personalKeys(storage).length > 0 ? "legacy" : "fresh", migratedFrom: null };
}

export interface StorageMigration {
  before: StorageState;
  after: StorageState;
  // What was done, in words, for the diagnostics.
  actions: string[];
}

export function migrateStorage(storage: Storage = window.localStorage): StorageMigration {
  const before = readStorageState(storage);
  const actions: string[] = [];

  try {
    if (storage.getItem(BINDING_PENDING_KEY) !== null) {
      return { before, after: before, actions: ["migração adiada até a recuperação da troca de conta"] };
    }
    // A sync record this version cannot read is rebuilt by the next sync; the data is never touched.
    const raw = storage.getItem(SYNC_META_KEY);

    if (raw !== null) {
      let usable = false;

      try {
        usable = (JSON.parse(raw) as { version?: unknown } | null)?.version === 1;
      } catch {
        usable = false;
      }

      if (!usable) {
        storage.removeItem(SYNC_META_KEY);
        actions.push(`${SYNC_META_KEY} ilegível: descartado (a próxima sincronização o refaz)`);
      }
    }

    if (before.version === null || before.version < STORAGE_VERSION) {
      const migratedFrom = before.generation === "legacy" ? 1 : before.version;

      storage.setItem(VERSION_KEY, JSON.stringify({ version: STORAGE_VERSION, migratedFrom, at: new Date().toISOString() }));
      actions.push(
        before.generation === "legacy"
          ? "armazenamento de antes do Sprint 22 marcado como versão 2 (os dados sem dono serão atribuídos ao administrador inicial quando ele entrar)"
          : "armazenamento marcado como versão 2",
      );
    }
  } catch (error) {
    actions.push(`não foi possível migrar o armazenamento: ${error instanceof Error ? error.message : String(error)}`);
  }

  return { before, after: readStorageState(storage), actions };
}

// Whose learning data the browser's keys hold, for the diagnostics.
export function describeOwnership(storage: Storage = window.localStorage, signedInAs: string | null = null): string {
  const owner = storage.getItem(OWNER_KEY);
  const hasData = personalKeys(storage).length > 0;

  if (signedInAs !== null) {
    return owner === signedInAs ? `bound to ${signedInAs}` : `NOT bound (owner ${owner ?? "none"}, signed in as ${signedInAs})`;
  }

  if (owner !== null) {
    return `bound to ${owner} (nobody signed in)`;
  }

  return hasData ? "unbound: legacy data without owner (belongs to the bootstrap administrator; bound at sign-in)" : "unbound: no learning data yet (binds at sign-in)";
}
