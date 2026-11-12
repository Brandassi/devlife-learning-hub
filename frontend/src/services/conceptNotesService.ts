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
    window.localStorage.setItem(storageKey(conceptId), notes);
    revision += 1;
  } catch {
    // Quota or privacy mode: the notes stay editable but are not persisted.
  }
}

export function clearNotes(conceptId: string): void {
  try {
    window.localStorage.removeItem(storageKey(conceptId));
    revision += 1;
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
