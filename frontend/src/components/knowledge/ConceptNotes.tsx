import { useCallback, useEffect, useRef, useState } from "react";
import { getPlatformSession } from "../../platform/identity/session";
import {
  clearNotes,
  clearDraftNotes,
  loadDraftNotes,
  loadNotes,
  saveDraftNotes,
  saveNotes,
  subscribeToNoteChanges,
} from "../../services/conceptNotesService";
import { conceptSectionIds } from "../../routes";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import Button from "../ui/Button";

interface ConceptNotesProps {
  conceptId: string;
}

type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

const AUTOSAVE_DELAY_MS = 600;
const CLEAR_CONFIRM_COOLDOWN_MS = 450;

const saveLabels: Record<SaveState, string> = {
  idle: "Salvo neste navegador",
  saving: "Salvando neste navegador…",
  saved: "Salvo neste navegador",
  error: "Não foi possível acessar ou salvar neste navegador. O texto desta tela foi preservado; tente novamente.",
  conflict: "Outra aba atualizou esta nota. Escolha qual versão manter.",
};

// Mount with key={conceptId}: each concept gets its own notes state.
export default function ConceptNotes({ conceptId }: ConceptNotesProps) {
  const [initialState] = useState(() => {
    try {
      const current = loadNotes(conceptId);
      const draft = loadDraftNotes(conceptId);
      return {
        notes: draft ?? current,
        remoteVersion: draft === null ? null : current,
        error: false,
      };
    } catch {
      return { notes: "", remoteVersion: null, error: true };
    }
  });
  const [notes, setNotes] = useState(initialState.notes);
  const [saveState, setSaveState] = useState<SaveState>(
    initialState.error
      ? "error"
      : initialState.remoteVersion === null
        ? "idle"
        : "conflict",
  );
  const [remoteVersion, setRemoteVersion] = useState<string | null>(initialState.remoteVersion);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  const [lastLocalSaveAt, setLastLocalSaveAt] = useState(0);
  const latest = useRef(notes);
  const timer = useRef<number | undefined>(undefined);
  const clearCooldownTimer = useRef<number | undefined>(undefined);
  const clearArmedAt = useRef(0);
  const dirty = useRef(initialState.remoteVersion !== null);
  const remoteVersionRef = useRef<string | null>(remoteVersion);
  const syncStatus = useSyncStatus();

  const persistCurrentNote = useCallback((updateUi = true) => {
    window.clearTimeout(timer.current);
    timer.current = undefined;

    if (!dirty.current) {
      return true;
    }

    if (!updateUi && getPlatformSession().authentication === "none") {
      return false;
    }

    if (remoteVersionRef.current !== null) {
      const saved = saveDraftNotes(conceptId, latest.current);
      if (updateUi) setSaveState(saved ? "conflict" : "error");
      return false;
    }

    if (!saveNotes(conceptId, latest.current)) {
      if (updateUi) setSaveState("error");
      return false;
    }

    if (!clearDraftNotes(conceptId)) {
      if (updateUi) setSaveState("error");
      return false;
    }

    dirty.current = false;
    setLastLocalSaveAt(Date.now());
    if (updateUi) setSaveState("saved");
    return true;
  }, [conceptId]);

  useEffect(() => {
    const flush = () => {
      persistCurrentNote();
    };

    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);

    return () => {
      window.clearTimeout(clearCooldownTimer.current);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      persistCurrentNote(false);
    };
  }, [persistCurrentNote]);

  useEffect(
    () =>
      subscribeToNoteChanges(conceptId, (changedConceptId, changedNotes) => {
        if (changedConceptId !== conceptId) return;
        if (changedNotes === null) {
          setSaveState("error");
          return;
        }
        if (changedNotes === latest.current) return;

        if (dirty.current) {
          window.clearTimeout(timer.current);
          timer.current = undefined;
          remoteVersionRef.current = changedNotes;
          const draftSaved = saveDraftNotes(conceptId, latest.current);
          setRemoteVersion(changedNotes);
          setSaveState(draftSaved ? "conflict" : "error");
          return;
        }

        latest.current = changedNotes;
        setNotes(changedNotes);
        setLastLocalSaveAt(Date.now());
        setSaveState("saved");
      }),
    [conceptId],
  );

  const handleChange = (value: string) => {
    latest.current = value;
    dirty.current = true;
    setNotes(value);
    const hasConflict = remoteVersionRef.current !== null;
    const draftSaved = hasConflict ? saveDraftNotes(conceptId, value) : true;
    setSaveState(hasConflict ? (draftSaved ? "conflict" : "error") : "saving");

    window.clearTimeout(timer.current);
    if (hasConflict) {
      timer.current = undefined;
      return;
    }

    timer.current = window.setTimeout(() => {
      persistCurrentNote();
    }, AUTOSAVE_DELAY_MS);
  };

  const keepLocalVersion = () => {
    remoteVersionRef.current = null;
    setRemoteVersion(null);
    if (!persistCurrentNote()) {
      remoteVersionRef.current = remoteVersion;
      setRemoteVersion(remoteVersion);
      setSaveState("conflict");
    }
  };

  const useOtherVersion = () => {
    if (remoteVersion === null) return;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    remoteVersionRef.current = null;
    dirty.current = false;
    latest.current = remoteVersion;
    setNotes(remoteVersion);
    setRemoteVersion(null);
    clearDraftNotes(conceptId);
    setLastLocalSaveAt(Date.now());
    setSaveState("saved");
  };

  const cancelClear = () => {
    window.clearTimeout(clearCooldownTimer.current);
    clearCooldownTimer.current = undefined;
    clearArmedAt.current = 0;
    setClearArmed(false);
    setConfirmClear(false);
  };

  const requestClear = () => {
    window.clearTimeout(clearCooldownTimer.current);
    setClearArmed(false);
    clearArmedAt.current = Date.now() + CLEAR_CONFIRM_COOLDOWN_MS;
    setConfirmClear(true);
    clearCooldownTimer.current = window.setTimeout(() => {
      clearCooldownTimer.current = undefined;
      setClearArmed(true);
    }, CLEAR_CONFIRM_COOLDOWN_MS);
  };

  const handleClear = () => {
    if (!confirmClear || !clearArmed || Date.now() < clearArmedAt.current) {
      return;
    }

    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (!clearNotes(conceptId)) {
      setSaveState("error");
      cancelClear();
      return;
    }
    if (!clearDraftNotes(conceptId)) {
      setSaveState("error");
      cancelClear();
      return;
    }

    dirty.current = false;
    latest.current = "";
    setNotes("");
    remoteVersionRef.current = null;
    setRemoteVersion(null);
    setSaveState("saved");
    setLastLocalSaveAt(Date.now());
    cancelClear();
  };

  const remoteSyncLabel = (() => {
    if (syncStatus.mode === "local") return "Sincronização remota desativada.";
    if (syncStatus.state === "offline" || syncStatus.state === "error") {
      return `Sincronização pendente: ${syncStatus.error?.title ?? "serviço indisponível"}.`;
    }
    if (syncStatus.state === "conflict") return "Sincronização pendente: há um conflito para resolver.";

    const lastSyncedAt = syncStatus.lastSyncedAt ? Date.parse(syncStatus.lastSyncedAt) : 0;
    if (
      saveState === "saving" ||
      saveState === "error" ||
      syncStatus.state === "pending" ||
      syncStatus.state === "syncing" ||
      syncStatus.state === "connecting" ||
      (lastLocalSaveAt > 0 && lastSyncedAt < lastLocalSaveAt)
    ) {
      return "Sincronização pendente.";
    }

    return "Sincronizado.";
  })();

  return (
    <div className="notes" id={conceptSectionIds.notes}>
      <div className="notes__header">
        <label htmlFor={`notes-${conceptId}`} className="eyebrow">
          Notas pessoais
        </label>

        <span className="notes__state" role="status" aria-live="polite">
          {saveLabels[saveState]}
        </span>
      </div>

      <p className="notes__sync-state" role="status" aria-live="polite">
        {remoteSyncLabel}
      </p>

      {remoteVersion !== null && (
        <div className="notes__conflict" role="status">
          <p>Uma versão diferente desta nota chegou de outra aba. Seu texto atual foi preservado.</p>
          <div className="notes__conflict-actions">
            <Button type="button" size="sm" onClick={keepLocalVersion}>Manter esta versão</Button>
            <Button type="button" variant="neutral" size="sm" onClick={useOtherVersion}>Usar a versão da outra aba</Button>
          </div>
        </div>
      )}

      <textarea
        id={`notes-${conceptId}`}
        className="notes__field"
        value={notes}
        rows={6}
        placeholder="Escreva o que você quer lembrar sobre este conceito…"
        onChange={(event) => handleChange(event.target.value)}
      />

      {notes !== "" && (
        !confirmClear ? (
          <div className="notes__clear-actions">
            <Button
              type="button"
              variant="danger"
              size="sm"
              subtle
              className="notes__clear"
              onClick={requestClear}
            >
              Limpar notas
            </Button>
          </div>
        ) : (
          <div className="notes__confirm" role="group" aria-label="Confirmar limpeza das notas">
            <p className="notes__confirm-text">
              Tem certeza que deseja apagar esta nota pessoal?
            </p>
            <div className="notes__clear-actions notes__clear-actions--spaced">
              <Button type="button" variant="neutral" size="sm" onClick={cancelClear}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                className="notes__clear-confirm"
                disabled={!clearArmed}
                onClick={handleClear}
              >
                Confirmar limpeza
              </Button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
