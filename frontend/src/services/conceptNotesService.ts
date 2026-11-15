import { recordLearningEvent } from "../persistence/learningEventDispatcher";

// Personal notes live next to the learner, in localStorage, one entry per
// concept: "notes:<conceptId>". They are independent from the progress store.
// The knowledge search reads them through listNotes and learns that they
// changed through getNotesRevision.

const KEY_PREFIX = "notes:";

// Counts every change, so a consumer can tell whether what it read is stale.
let revision = 0;

function storageKey(conceptId: string): string {
  return `${KEY_PREFIX}${conceptId}`;
}

export function getNotesRevision(): number {
  return revision;
}

if (typeof window !== "undefined") {
  // Notes edited in another tab.
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(KEY_PREFIX)) {
      revision += 1;
    }
  });
}

export function loadNotes(conceptId: string): string {
  try {
    return window.localStorage.getItem(storageKey(conceptId)) ?? "";
  } catch {
    return "";
  }
}

export interface ConceptNote {
  conceptId: string;
  notes: string;
}

// Every saved note, in no particular order.
export function listNotes(): ConceptNote[] {
  const found: ConceptNote[] = [];

  try {
    const { localStorage } = window;

    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);

      if (key === null || !key.startsWith(KEY_PREFIX)) {
        continue;
      }

      const notes = localStorage.getItem(key) ?? "";

      if (notes.trim() !== "") {
        found.push({ conceptId: key.slice(KEY_PREFIX.length), notes });
      }
    }
  } catch {
    // Storage unavailable: there are no notes to list.
  }

  return found;
}

// Empty notes are removed instead of stored.
export function saveNotes(conceptId: string, notes: string): void {
  if (notes.trim() === "") {
    clearNotes(conceptId);
    return;
  }

  try {
    const previous = window.localStorage.getItem(storageKey(conceptId));

    window.localStorage.setItem(storageKey(conceptId), notes);
    revision += 1;
    announce(conceptId, previous, notes);
  } catch {
    // Quota or privacy mode: the notes stay editable but are not persisted.
  }
}

// The note as a learning event: written for the first time, or edited. The notes autosave after every pause in
// typing, so one concept's edits are announced at most once a minute (a person writing for ten minutes did one thing).
const NOTE_EVENT_EVERY_MS = 60_000;
const lastAnnounced = new Map<string, number>();

function announce(conceptId: string, previous: string | null, notes: string): void {
  if (previous === notes) {
    return;
  }

  const created = previous === null || previous.trim() === "";
  const at = Date.now();

  if (!created && at - (lastAnnounced.get(conceptId) ?? 0) < NOTE_EVENT_EVERY_MS) {
    return;
  }

  lastAnnounced.set(conceptId, at);
  recordLearningEvent({ eventType: "NOTE_TAKEN", conceptId, payload: { action: created ? "created" : "edited", length: notes.length } });
}

export function clearNotes(conceptId: string): void {
  try {
    window.localStorage.removeItem(storageKey(conceptId));
    revision += 1;
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
