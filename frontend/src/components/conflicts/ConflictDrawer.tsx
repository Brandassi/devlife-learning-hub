import { CheckCircle2, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConflictCenterState, useConflicts } from "../../hooks/useConflictCenter";
import { useThemePreview } from "../../platform/theme/themePreview";
import MascotSpotlight from "../mascot/MascotSpotlight";
import { conflictCenter } from "../../platform/sync/conflictCenterStore";
import { formatRelative } from "../../platform/sync/format";
import { concepts } from "../../services/generatedData";
import ConflictInspector from "./ConflictInspector";

const titles = new Map(concepts.map((concept) => [concept.id, concept.title]));
const titleOf = (key: string): string => titles.get(key) ?? key;

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The Conflict Center: notes that were edited on two devices, listed and settled one by one. A drawer, not a page:
// it opens over whatever the person was doing and leaves it as it was.
export default function ConflictDrawer() {
  const { open, selected } = useConflictCenterState();
  const data = useConflicts(open);
  const preview = useThemePreview();
  const panel = useRef<HTMLElement | null>(null);
  const opener = useRef<Element | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    opener.current = document.activeElement;
    panel.current?.focus();

    // "há 2 minutos" stays right while the drawer is open.
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => {
      window.clearTimeout(first);
      window.clearInterval(tick);

      if (opener.current instanceof HTMLElement) {
        opener.current.focus();
      }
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

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      event.stopPropagation();

      if (selected !== null) {
        conflictCenter.select(null);
      } else {
        conflictCenter.close();
      }

      return;
    }

    if (event.key !== "Tab" || panel.current === null) {
      return;
    }

    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];

    if (items.length === 0) {
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];

    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="conflict-drawer" role="presentation" onKeyDown={onKeyDown}>
      <div className="conflict-drawer__scrim" onClick={() => conflictCenter.close()} aria-hidden="true" />

      <aside ref={panel} className="conflict-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="conflict-drawer-title" tabIndex={-1}>
        <header className="conflict-drawer__header">
          <div>
            <h2 className="conflict-drawer__title" id="conflict-drawer-title">
              Conflitos
            </h2>

            <p className="conflict-drawer__subtitle">Anotações editadas em dois dispositivos</p>
          </div>

          <button type="button" className="conflict-drawer__close" onClick={() => conflictCenter.close()} aria-label="Fechar">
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
              onBack={() => conflictCenter.select(null)}
              onDone={() => {
                conflictCenter.select(null);
                data.reload();
              }}
            />
          ) : data.failed && data.conflicts.length === 0 ? (
            <p className="conflict-empty" role="status">
              Não foi possível carregar os conflitos agora. A Devlife tenta de novo sozinha.
            </p>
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
        </div>
      </aside>
    </div>
  );
}
