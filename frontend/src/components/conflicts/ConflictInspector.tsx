import { ArrowLeft, Check, GitMerge, PenLine } from "lucide-react";
import { useMemo, useState } from "react";
import { toStorageError } from "../../persistence/errors";
import type { ConflictRecord, ResolveChoice } from "../../persistence/syncClient";
import { resolveNoteConflict } from "../../persistence/syncService";
import { notify } from "../../platform/notifications/notify";
import { viewOf } from "../../platform/sync/noteConflicts";
import { diffNotes, diffStats, suggestMerge } from "../../platform/sync/noteDiff";
import Button from "../ui/Button";
import DiffPane from "./DiffPane";

interface ConflictInspectorProps {
  conflict: ConflictRecord;
  title: string;
  deviceNames: ReadonlyMap<string, string>;
  currentDeviceId: string | null;
  onBack: () => void;
  onUnsavedChange: (unsaved: boolean) => void;
  // The conflict is settled (here) or turned out to be settled already (elsewhere).
  onDone: () => void;
}

function localSubtitle(id: string | null, names: ReadonlyMap<string, string>, current: string | null): string {
  const customName = id ? names.get(id) : undefined;
  if (customName && id === current) {
    return `${customName} · versão salva neste navegador`;
  }
  return "Versão salva neste navegador";
}

function remoteSubtitle(id: string | null, names: ReadonlyMap<string, string>, current: string | null): string {
  const customName = id && id !== current ? names.get(id) : undefined;
  return customName ? `${customName} · versão recebida da sincronização` : "Versão recebida de outro dispositivo";
}

// Looks at one note that was edited on two devices, side by side, and settles it. Nothing here deletes a version:
// both texts stay in the conflict's record whatever is chosen.
export default function ConflictInspector({ conflict, title, deviceNames, currentDeviceId, onBack, onDone, onUnsavedChange }: ConflictInspectorProps) {
  const view = useMemo(() => viewOf(conflict, currentDeviceId), [conflict, currentDeviceId]);
  const segments = useMemo(() => diffNotes(view.mine ?? "", view.theirs ?? ""), [view]);
  const stats = useMemo(() => diffStats(segments), [segments]);
  const [merging, setMerging] = useState(false);
  const [draft, setDraft] = useState(() => suggestMerge(view.mine, view.theirs));
  const [draftChanged, setDraftChanged] = useState(false);
  const [busy, setBusy] = useState<ResolveChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function settle(choice: ResolveChoice, value?: string): Promise<void> {
    setBusy(choice);
    setError(null);

    try {
      const outcome = await resolveNoteConflict(conflict, choice, value);

      if (outcome === "kept-edit") {
        notify.conflictKeptEdit(title);
      } else {
        const resolutionMode =
          choice === "custom" ? "merged" : choice === view.chooseMine ? "mine" : "theirs";
        notify.conflictResolved(title, resolutionMode);
      }

      onDone();
    } catch (failure) {
      const problem = toStorageError(failure);

      if (problem.code === "NOT_FOUND") {
        notify.conflictFailure("Este conflito já foi resolvido em outro dispositivo.");
        onDone();
      } else {
        setError(problem.code === "SERVER_UNREACHABLE" ? "Sem conexão com o servidor agora. Nada foi alterado: tente de novo." : problem.message);
      }
    } finally {
      setBusy(null);
    }
  }

  const working = busy !== null;
  const bothSame = view.mine === view.theirs;

  return (
    <div className="conflict-inspector">
      <button
        type="button"
        className="conflict-back"
        onClick={() => {
          if (draftChanged) {
            setError("Seu texto mesclado ainda não foi salvo. Salve a mesclagem ou cancele explicitamente antes de voltar.");
            return;
          }
          onBack();
        }}
        disabled={working}
      >
        <ArrowLeft size={15} strokeWidth={1.6} aria-hidden="true" />
        Todos os conflitos
      </button>

      <h3 className="conflict-inspector__title">{title}</h3>

      <p className="conflict-inspector__lead">
        Você editou esta anotação em dois dispositivos. Escolha o que fica: as duas versões continuam guardadas.
      </p>

      <div className="conflict-diff">
        <DiffPane
          side="mine"
          title="Este dispositivo (local)"
          subtitle={localSubtitle(view.mineDeviceId, deviceNames, currentDeviceId)}
          segments={segments}
          deleted={view.mine === null}
        />

        <DiffPane
          side="theirs"
          title="Outro dispositivo (remoto)"
          subtitle={remoteSubtitle(view.theirsDeviceId, deviceNames, currentDeviceId)}
          segments={segments}
          deleted={view.theirs === null}
        />
      </div>

      <p className="conflict-inspector__stats" aria-live="polite">
        {bothSame
          ? "Os textos são iguais."
          : `${stats.onlyMine} ${stats.onlyMine === 1 ? "palavra só" : "palavras só"} na sua · ${stats.onlyTheirs} ${stats.onlyTheirs === 1 ? "palavra só" : "palavras só"} na outra`}
      </p>

      {merging ? (
        <div className="conflict-merge">
          <label className="conflict-merge__label" htmlFor="conflict-merge-text">
            Texto final
          </label>

          <textarea
            id="conflict-merge-text"
            className="conflict-merge__editor"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setDraftChanged(true);
              onUnsavedChange(true);
            }}
            rows={9}
            spellCheck
            autoFocus
            disabled={working}
          />

          <p className="conflict-merge__hint">Começa com a outra versão e as linhas que só você escreveu. Edite como quiser.</p>

          <div className="conflict-actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void settle("custom", draft)}
              disabled={working || draft.trim() === ""}
            >
              <Check size={15} strokeWidth={1.8} aria-hidden="true" />
              {busy === "custom" ? "Salvando…" : "Salvar versão mesclada"}
            </Button>

            <Button
              variant="neutral"
              size="sm"
              subtle
              onClick={() => {
                setDraft(suggestMerge(view.mine, view.theirs));
                setDraftChanged(false);
                onUnsavedChange(false);
                setError(null);
                setMerging(false);
              }}
              disabled={working}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="conflict-actions">
          <Button variant="neutral" size="sm" onClick={() => void settle(view.chooseMine)} disabled={working}>
            {busy === view.chooseMine ? "Salvando…" : view.mine === null ? "Manter apagada" : "Manter a minha"}
          </Button>

          <Button variant="neutral" size="sm" onClick={() => void settle(view.chooseTheirs)} disabled={working}>
            {busy === view.chooseTheirs ? "Salvando…" : view.theirs === null ? "Adotar exclusão" : "Adotar a outra"}
          </Button>

          <Button variant="primary" size="sm" onClick={() => setMerging(true)} disabled={working || view.mine === null || view.theirs === null}>
            <GitMerge size={15} strokeWidth={1.8} aria-hidden="true" />
            Mesclar
          </Button>
        </div>
      )}

      {error && (
        <p className="conflict-error" role="alert">
          <PenLine size={14} strokeWidth={1.6} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
