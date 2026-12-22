import { CheckCircle2, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useConflictCenterState, useConflicts } from "../../hooks/useConflictCenter";
import { useThemePreview } from "../../platform/theme/themePreview";
import MascotSpotlight from "../mascot/MascotSpotlight";
import { conflictCenter } from "../../platform/sync/conflictCenterStore";
import { formatRelative } from "../../platform/sync/format";
import { concepts } from "../../services/generatedData";
import ConflictInspector from "./ConflictInspector";

const titles = new Map(concepts.map((concept) => [concept.id, concept.title]));
const titleOf = (_key: string): string => titles.get(_key) ?? "Anotação de aula";

// The Conflict Center: notes that were edited on two devices, listed and settled one by one. A drawer, not a page:
// it opens over whatever the person was doing and leaves it as it was.
export default function ConflictDrawer() {
  const { open, selected } = useConflictCenterState();
  const data = useConflicts(open);
  const preview = useThemePreview();
  const panel = useRef<HTMLElement | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [draftState, setDraftState] = useState<{ conflictId: number; unsaved: boolean } | null>(null);
  const [closeWarning, setCloseWarning] = useState<{ conflictId: number; message: string } | null>(null);
  const hasUnsavedDraft = selected !== null && draftState?.conflictId === selected && draftState.unsaved;

  function warnAboutUnsavedDraft() {
    if (selected !== null && hasUnsavedDraft) {
      setCloseWarning({
        conflictId: selected,
        message: "Há texto mesclado ainda não salvo. Salve a mesclagem ou cancele explicitamente antes de fechar.",
      });
      return true;
    }
    return false;
  }

  function requestClose() {
    if (warnAboutUnsavedDraft()) return;
    conflictCenter.close();
  }

  function requestBack() {
    if (warnAboutUnsavedDraft()) return;
    conflictCenter.select(null);
  }

  useDialogFocus(
    panel,
    requestClose,
    open,
  );

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    // "há 2 minutos" stays right while the drawer is open.
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => {
      window.clearTimeout(first);
      window.clearInterval(tick);
    };
  }, [open]);

  // The conflict being looked at is settled (here or on another device): back to the list.
  const current = useMemo(() => data.conflicts.find((conflict) => conflict.id === selected) ?? null, [data.conflicts, selected]);

  useEffect(() => {
    if (open && selected !== null && !data.loading && current === null) {
      conflictCenter.select(null);
    }
  }, [open, selected, data.loading, current]);

  if (!open) {
    return null;
  }

  return (
    <div className="conflict-drawer" role="presentation">
      <div className="conflict-drawer__scrim" onClick={requestClose} aria-hidden="true" />

      <aside ref={panel} className="conflict-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="conflict-drawer-title" tabIndex={-1}>
        <header className="conflict-drawer__header">
          <div>
            <h2 className="conflict-drawer__title" id="conflict-drawer-title">
              Conflitos
            </h2>

            <p className="conflict-drawer__subtitle">Anotações editadas em dois dispositivos</p>
          </div>

          <button type="button" className="conflict-drawer__close" onClick={requestClose} aria-label="Fechar">
            <X size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </header>

        <div className="conflict-drawer__body">
          {current !== null ? (
            <ConflictInspector
              key={current.id}
              conflict={current}
              title={titleOf(current.key)}
              deviceNames={data.deviceNames}
              currentDeviceId={data.currentDeviceId}
              onUnsavedChange={(unsaved) => {
                setDraftState({ conflictId: current.id, unsaved });
                if (unsaved) setCloseWarning(null);
              }}
              onBack={requestBack}
              onDone={() => {
                setDraftState({ conflictId: current.id, unsaved: false });
                setCloseWarning(null);
                conflictCenter.select(null);
                data.reload();
              }}
            />
          ) : data.failed && data.conflicts.length === 0 ? (
            <div className="conflict-load-error" role="alert">
              <p>Não foi possível carregar os conflitos. Seus dados continuam preservados.</p>
              <button type="button" className="conflict-load-error__retry" onClick={data.reload}>
                Tentar carregar novamente
              </button>
            </div>
          ) : data.conflicts.length === 0 && preview && !data.loading ? (
            <MascotSpotlight variant="empty-state" title="Tudo em dia" text="Nenhum conflito: suas anotações estão iguais em todos os dispositivos." />
          ) : data.conflicts.length === 0 ? (
            <p className="conflict-empty" role="status">
              <CheckCircle2 size={18} strokeWidth={1.6} aria-hidden="true" />
              {data.loading ? "Carregando…" : "Nenhum conflito. Suas anotações estão em dia em todos os dispositivos."}
            </p>
          ) : (
            <ul className="conflict-list">
              {data.conflicts.map((conflict) => {
                const lost = conflict.deviceId === data.currentDeviceId;
                const other = lost ? conflict.remoteDeviceId : conflict.deviceId;
                const where = other === null ? "outro dispositivo" : (data.deviceNames.get(other) ?? "outro dispositivo");

                return (
                  <li key={conflict.id}>
                    <button type="button" className="conflict-item" onClick={() => conflictCenter.select(conflict.id)}>
                      <span className="conflict-item__main">
                        <span className="conflict-item__title">{titleOf(conflict.key)}</span>

                        <span className="conflict-item__meta">
                          Editada também em {where} · {formatRelative(conflict.createdAt, now)}
                        </span>
                      </span>

                      <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {closeWarning?.conflictId === selected && <p className="conflict-error" role="alert">{closeWarning.message}</p>}
        </div>
      </aside>
    </div>
  );
}
