import { useState } from "react";
import { Link } from "react-router-dom";
import type { SyncCenter } from "../../hooks/useSyncCenter";
import {
  previewManualSync,
  pullRemoteToLocal,
  pushLocalToRemote,
  syncNow,
} from "../../persistence/syncService";
import type { ManualSyncPreview } from "../../persistence/syncService";
import { mayRun } from "../../platform/sync/syncCenterService";
import type { ManualAction } from "../../platform/sync/syncCenterService";
import { paths } from "../../routes";
import BackupSummaryTable from "../backup/BackupSummaryTable";
import Button from "../ui/Button";
import Card from "../ui/Card";

type Panel = "push" | "pull";

interface Message {
  tone: "success" | "warning" | "error";
  text: string;
}

const SYNC_RESULTS: Record<string, Message> = {
  synced: { tone: "success", text: "Já estava tudo em dia: nada precisou ser enviado nem recebido." },
  pushed: { tone: "success", text: "As alterações do navegador foram enviadas ao MySQL." },
  pulled: { tone: "success", text: "Os dados do MySQL foram trazidos para o navegador." },
  conflict: {
    tone: "warning",
    text: "Os dados dos dois lados mudaram e são diferentes. Nada foi sobrescrito: resolva o conflito na página Recuperação.",
  },
  failed: { tone: "error", text: "Não foi possível sincronizar agora. O histórico abaixo mostra o motivo." },
};

// The three things the learner can ask for by hand. "Sincronizar agora" runs
// the engine's own rules (it only moves what is behind, and never overwrites
// when both sides changed). Push and pull are explicit and one-way: each shows
// what it would do and needs a confirmation.
export default function ManualActions({ center }: { center: SyncCenter }) {
  const { status, refresh } = center;
  const remote = status.mode !== "local";
  const [panel, setPanel] = useState<Panel | null>(null);
  const [preview, setPreview] = useState<ManualSyncPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function open(next: Panel) {
    setMessage(null);
    setConfirmed(false);
    setPanel(next);
    setPreview(null);
    setLoading(true);

    try {
      setPreview(await previewManualSync());
    } catch {
      setMessage({ tone: "error", text: "Não foi possível ler os dados do MySQL para comparar." });
      setPanel(null);
    } finally {
      setLoading(false);
    }
  }

  function close() {
    setPanel(null);
    setPreview(null);
    setConfirmed(false);
  }

  async function runSync() {
    setBusy(true);
    setMessage(null);

    const outcome = await syncNow();

    setMessage(SYNC_RESULTS[outcome]);
    setBusy(false);
    void refresh();
  }

  async function runPanel() {
    if (panel === null || preview === null) {
      return;
    }

    setBusy(true);

    if (panel === "push") {
      const outcome = await pushLocalToRemote();

      setMessage(
        outcome === "pushed"
          ? { tone: "success", text: `Enviado ao MySQL: ${preview.toRemote} ${preview.toRemote === 1 ? "registro" : "registros"}.` }
          : outcome === "refused"
            ? { tone: "warning", text: "Nada foi enviado: o navegador não tem dados para enviar." }
            : { tone: "error", text: "O envio falhou. O histórico abaixo mostra o motivo; nada foi apagado." },
      );
    } else {
      // On success the page reloads, so the stores read what was brought.
      const outcome = await pullRemoteToLocal();

      if (outcome !== "pulled") {
        setMessage(
          outcome === "refused"
            ? { tone: "warning", text: "Nada foi trazido: o MySQL não tem dados." }
            : { tone: "error", text: "O recebimento falhou. O histórico abaixo mostra o motivo; nada foi apagado." },
        );
      }
    }

    setBusy(false);
    close();
    void refresh();
  }

  const disabledReason = !remote ? "Disponível nos modos Híbrido e Nuvem" : undefined;
  const blocked =
    panel === "push" ? preview?.localEmpty : panel === "pull" ? preview?.remoteEmpty : false;

  function button(action: ManualAction, label: string, onClick: () => void, variant: "primary" | "neutral" | "warning") {
    return (
      <Button
        variant={variant}
        disabled={!remote || busy || !mayRun(action)}
        title={disabledReason}
        onClick={onClick}
      >
        {label}
      </Button>
    );
  }

  return (
    <Card>
      <h3 className="card-title">Ações manuais</h3>
      <p className="backup-lead">
        {remote
          ? "A Devlife sincroniza sozinha. Use estas ações só quando quiser forçar um lado."
          : "No modo Local não há MySQL para sincronizar. As ações ficam disponíveis nos modos Híbrido e Nuvem."}
      </p>

      <div className="backup-actions">
        {button("sync", busy && panel === null ? "Sincronizando…" : "Sincronizar agora", () => void runSync(), "neutral")}
        {button("push", "Enviar: navegador → MySQL", () => void open("push"), "warning")}
        {button("pull", "Trazer: MySQL → navegador", () => void open("pull"), "warning")}
      </div>

      {message && (
        <div className={`backup-feedback backup-feedback--${message.tone}`} role="status">
          <p>{message.text}</p>
        </div>
      )}

      {panel !== null && (
        <div className="sync-confirm" role="region" aria-label="Confirmação">
          {loading || preview === null ? (
            <p className="stat__hint">Comparando o navegador com o MySQL…</p>
          ) : (
            <>
              <h4 className="sync-confirm__title">
                {panel === "push" ? "Enviar o navegador para o MySQL" : "Trazer o MySQL para o navegador"}
              </h4>

              <p className="backup-lead">
                {panel === "push"
                  ? `Os dados do MySQL serão substituídos pelos deste navegador. ${preview.toRemote} ${preview.toRemote === 1 ? "registro será gravado" : "registros serão gravados"}.`
                  : `Os dados deste navegador (${window.location.origin}) serão substituídos pelos do MySQL e a página será recarregada. ${preview.toLocal} ${preview.toLocal === 1 ? "registro será gravado" : "registros serão gravados"}.`}
              </p>

              <BackupSummaryTable
                summary={preview.local}
                current={preview.remote}
                summaryLabel="Neste navegador"
                currentLabel="No MySQL"
              />

              {blocked ? (
                <div className="backup-feedback backup-feedback--warning" role="alert">
                  <p>
                    {panel === "push"
                      ? "O navegador não tem dados: enviar apagaria o MySQL. A ação está bloqueada."
                      : "O MySQL não tem dados: trazer apagaria o navegador. A ação está bloqueada."}
                  </p>
                </div>
              ) : (
                <>
                  {panel === "pull" && (
                    <p className="backup-note">
                      Antes de continuar, faça um backup em <Link to={paths.recovery}>Recuperação</Link>: esta ação
                      substitui o progresso deste navegador.
                    </p>
                  )}

                  <div className="backup-confirm">
                    <label className="backup-check">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                        disabled={busy}
                      />
                      {panel === "push"
                        ? "Entendo que isto substitui os dados do MySQL."
                        : "Entendo que isto substitui o progresso deste navegador."}
                    </label>
                  </div>
                </>
              )}

              <div className="backup-actions">
                {!blocked && (
                  <Button variant="danger" disabled={!confirmed || busy} onClick={() => void runPanel()}>
                    {busy ? "Aguarde…" : panel === "push" ? "Enviar e substituir" : "Trazer e substituir"}
                  </Button>
                )}
                <Button variant="neutral" disabled={busy} onClick={close}>
                  Cancelar
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
