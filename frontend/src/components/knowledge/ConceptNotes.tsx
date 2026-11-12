import { useEffect, useRef, useState } from "react";
import {
  clearNotes,
  loadNotes,
  saveNotes,
} from "../../services/conceptNotesService";
import { conceptSectionIds } from "../../routes";
import Button from "../ui/Button";

interface ConceptNotesProps {
  conceptId: string;
}

type SaveState = "idle" | "saving" | "saved";

const AUTOSAVE_DELAY_MS = 600;

const saveLabels: Record<SaveState, string> = {
  idle: "",
  saving: "Salvando…",
  saved: "Salvo",
};

// Mount with key={conceptId}: each concept gets its own notes state.
export default function ConceptNotes({ conceptId }: ConceptNotesProps) {
  const [notes, setNotes] = useState(() => loadNotes(conceptId));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const latest = useRef(notes);
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);

  // Writes pending edits right away, so leaving the page never loses notes.
  useEffect(() => {
    const flush = () => {
      window.clearTimeout(timer.current);
      timer.current = undefined;

      if (dirty.current) {
        dirty.current = false;
        saveNotes(conceptId, latest.current);
      }
    };

    window.addEventListener("pagehide", flush);

    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [conceptId]);

  const handleChange = (value: string) => {
    latest.current = value;
    dirty.current = true;
    setNotes(value);
    setSaveState("saving");

    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      dirty.current = false;
      saveNotes(conceptId, latest.current);
      setSaveState("saved");
    }, AUTOSAVE_DELAY_MS);
  };

  const handleClear = () => {
    window.clearTimeout(timer.current);
    dirty.current = false;
    latest.current = "";
    clearNotes(conceptId);
    setNotes("");
    setSaveState("idle");
  };

  return (
    <div className="notes" id={conceptSectionIds.notes}>
      <div className="notes__header">
        <label htmlFor={`notes-${conceptId}`} className="eyebrow">
          Notas pessoais
        </label>

        <span className="notes__state" aria-live="polite">
          {saveLabels[saveState]}
        </span>
      </div>

      <textarea
        id={`notes-${conceptId}`}
        className="notes__field"
        value={notes}
        rows={6}
        placeholder="Escreva o que você quer lembrar sobre este conceito…"
        onChange={(event) => handleChange(event.target.value)}
      />

      {notes !== "" && (
        <Button
          variant="danger"
          size="sm"
          subtle
          className="notes__clear"
          onClick={handleClear}
        >
          Limpar notas
        </Button>
      )}
    </div>
  );
}
