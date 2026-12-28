import { recordLearningEvent } from "../persistence/learningEventDispatcher";

// Personal notes live next to the learner, in localStorage, one entry per
// concept: "notes:<conceptId>". They are independent from the progress store.
// The knowledge search reads them through listNotes and learns that they
// changed through getNotesRevision.

const KEY_PREFIX = "notes:";
const DRAFT_KEY_PREFIX = `${KEY_PREFIX}draft:`;

// Counts every change, so a consumer can tell whether what it read is stale.
let revision = 0;
const noteListeners = new Set<{
  conceptId: string;
  listener: (conceptId: string, notes: string | null) => void;
}>();

function storageKey(conceptId: string): string {
  return `${KEY_PREFIX}${conceptId}`;
}

export function getNotesRevision(): number {
  return revision;
}

export function reloadNotesFromStorage(): void {
  revision += 1;
  lastAnnounced.clear();
  noteListeners.forEach(({ conceptId, listener }) => {
    try {
      listener(conceptId, loadNotes(conceptId));
    } catch {
      listener(conceptId, null);
    }
  });
}

if (typeof window !== "undefined") {
  // Notes edited in another tab.
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(KEY_PREFIX)) {
      revision += 1;
    }

    if (event.key === null) {
      noteListeners.forEach(({ conceptId, listener }) => {
        try {
          listener(conceptId, loadNotes(conceptId));
        } catch {
          listener(conceptId, null);
        }
      });
    } else if (event.key.startsWith(KEY_PREFIX) && !event.key.startsWith(DRAFT_KEY_PREFIX)) {
      const conceptId = event.key.slice(KEY_PREFIX.length);
      noteListeners.forEach((subscription) => {
        if (subscription.conceptId === conceptId) {
          subscription.listener(conceptId, event.newValue ?? "");
        }
      });
    }
  });
}

export function subscribeToNoteChanges(
  conceptId: string,
  listener: (conceptId: string, notes: string | null) => void,
): () => void {
  const subscription = { conceptId, listener };
  noteListeners.add(subscription);

  return () => noteListeners.delete(subscription);
}

export function loadNotes(conceptId: string): string {
  try {
    return window.localStorage.getItem(storageKey(conceptId)) ?? "";
  } catch {
    throw new Error("Não foi possível ler as notas neste navegador.");
  }
}

export function loadDraftNotes(conceptId: string): string | null {
  try {
    return window.localStorage.getItem(`${DRAFT_KEY_PREFIX}${conceptId}`);
  } catch {
    throw new Error("Não foi possível ler o rascunho das notas neste navegador.");
  }
}

export function saveDraftNotes(conceptId: string, notes: string): boolean {
  try {
    window.localStorage.setItem(`${DRAFT_KEY_PREFIX}${conceptId}`, notes);
    revision += 1;
    return true;
  } catch {
    return false;
  }
}

export function clearDraftNotes(conceptId: string): boolean {
  try {
    window.localStorage.removeItem(`${DRAFT_KEY_PREFIX}${conceptId}`);
    revision += 1;
    return true;
  } catch {
    return false;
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

      if (key === null || !key.startsWith(KEY_PREFIX) || key.startsWith(DRAFT_KEY_PREFIX)) {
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
export function saveNotes(conceptId: string, notes: string): boolean {
  if (notes.trim() === "") {
    return clearNotes(conceptId);
  }

  try {
    const previous = window.localStorage.getItem(storageKey(conceptId));

    window.localStorage.setItem(storageKey(conceptId), notes);
    revision += 1;
    announce(conceptId, previous, notes);
    return true;
  } catch {
    return false;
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

export function clearNotes(conceptId: string): boolean {
  try {
    window.localStorage.removeItem(storageKey(conceptId));
    revision += 1;
    return true;
  } catch {
    return false;
  }
}
