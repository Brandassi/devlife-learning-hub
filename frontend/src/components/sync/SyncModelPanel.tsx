import { GitMerge, RefreshCw } from "lucide-react";
import { useCallback, useState } from "react";
import { fetchSyncDiagnostics, fetchSyncHistory, forceFullSync, getSyncDiagnostics } from "../../persistence/syncService";
import type { SyncState } from "../../persistence/syncService";
import type { HistoryEntry, SyncDiagnosticsResponse } from "../../persistence/syncClient";
import { useServerQuery } from "../../hooks/useServerQuery";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { conflictCenter } from "../../platform/sync/conflictCenterStore";
import { formatClock, formatRelative } from "../../platform/sync/format";
import Button from "../ui/Button";
import Card from "../ui/Card";

const REFRESH_MS = 15_000;

const stateLabels: Record<SyncState, string> = {
  local: "Local",
  connecting: "Conectando",
  synced: "Em dia",
  syncing: "Sincronizando",
  pending: "Pendente",
  offline: "Offline",
  conflict: "Conflito",
  error: "Erro",
};

const shortId = (id: string): string => (id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id);

interface Snapshot {
  diagnostics: SyncDiagnosticsResponse;
  history: HistoryEntry[];
}

// Module-level so useServerQuery can call it on a timer without reading again on every render.
async function loadAll(): Promise<Snapshot> {
  const [diagnostics, history] = await Promise.all([fetchSyncDiagnostics(), fetchSyncHistory(null, 40)]);

  return { diagnostics, history };
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" | "bad" | "idle" }) {
  return (
    <div className="sync-tile" data-tone={tone}>
      <dt>{label}</dt>
      <dd>
        {tone && <span className="sync-tile__dot" aria-hidden="true" />}
        {value}
      </dd>
      {hint && <span className="stat__hint">{hint}</span>}
    </div>
  );
}

function describe(entry: HistoryEntry, names: ReadonlyMap<string, string>): { what: string; detail: string } {
  const device = entry.deviceId === null ? "—" : (names.get(entry.deviceId) ?? shortId(entry.deviceId));

  if (entry.kind === "conflict-detected") {
    return { what: "Conflito detectado", detail: `${entry.key ?? ""} · ${device}` };
  }

  if (entry.kind === "conflict-resolved") {
    const how = entry.resolution === "custom" ? "versão mesclada" : entry.resolution === "local" ? "versão local" : entry.resolution === "remote" ? "versão remota" : (entry.resolution ?? "");

    return { what: "Conflito resolvido", detail: `${entry.key ?? ""} · ${how}` };
  }

  const way = entry.operation === "pull" ? "Recebido" : "Enviado";

  return { what: `${way} · ${entry.section}`, detail: `${entry.records ?? 0} ${entry.records === 1 ? "registro" : "registros"} · ${device}` };
}

// The synchronization as the server sees it (sync model v3): the position of this device against the server's, every
// device of the user, what happened lately, and a way to read everything again.
export default function SyncModelPanel({ nowMs }: { nowMs: number }) {
  const status = useSyncStatus();
  const { data, error, loading, refresh } = useServerQuery(loadAll, REFRESH_MS);
  const [forcing, setForcing] = useState(false);
  const [forced, setForced] = useState<string | null>(null);
  const local = getSyncDiagnostics();

  const force = useCallback(async () => {
    setForcing(true);
    setForced(null);

    try {
      const outcome = await forceFullSync();

      setForced(outcome === "failed" ? "Não foi possível agora. A Devlife tenta de novo sozinha." : "Sincronização completa concluída. Nada foi substituído.");
      refresh();
    } finally {
      setForcing(false);
    }
  }, [refresh]);

  if (local.engine !== "v3") {
    return null;
  }

  const diagnostics = data?.diagnostics;
  const history = data?.history ?? [];
  const names = new Map((diagnostics?.devices ?? []).map((device) => [device.deviceId, device.name]));
  const current = diagnostics?.devices.find((device) => device.current);
  const open = status.openConflicts;
  const stateText = open > 0 ? stateLabels.conflict : stateLabels[status.state];
  const stateTone = open > 0 ? "warn" : status.state === "synced" ? "ok" : status.state === "offline" || status.state === "error" ? "bad" : "warn";
  const behind = diagnostics !== undefined && local.watermark !== null && local.watermark < diagnostics.headSeq;

  return (
    <section className="sync-model" aria-label="Sincronização entre dispositivos">
      <h2 className="home-section-title">Sincronização entre dispositivos</h2>

      <dl className="sync-tiles" aria-label="Estado da sincronização entre dispositivos">
        <Tile label="Estado" value={stateText} tone={stateTone} hint={open > 0 ? `${open} anotação(ões) para decidir` : status.error?.title} />

        <Tile
          label="Marca local · servidor"
          value={`${local.watermark ?? "—"} · ${diagnostics?.headSeq ?? "—"}`}
          tone={diagnostics === undefined ? "idle" : behind ? "warn" : "ok"}
          hint={diagnostics === undefined ? undefined : behind ? "Este dispositivo está atrás do servidor" : "Este dispositivo leu tudo o que o servidor tem"}
        />

        <Tile label="Época" value={String(diagnostics?.epoch ?? local.epoch ?? "—")} hint="Muda se os dados do servidor forem restaurados" />

        <Tile label="Fila de envio" value={String(local.pending)} tone={local.pending === 0 ? "ok" : "warn"} hint="mudanças deste dispositivo esperando para sair" />

        <Tile label="Dispositivos" value={String(diagnostics?.devicesCount ?? "—")} />

        <Tile
          label="Último contato"
          value={current?.lastHeartbeatAt ? formatRelative(current.lastHeartbeatAt, nowMs) : "—"}
          hint={diagnostics ? `${diagnostics.records} registros · ${diagnostics.changes} mudanças` : undefined}
        />
      </dl>

      <p className="sync-model__device">
        Este dispositivo: <code>{diagnostics?.currentDeviceId ?? "—"}</code>
      </p>

      {error !== undefined && data === undefined && (
        <p className="study-section__empty" role="status">
          Não foi possível ler o diagnóstico do servidor agora.
        </p>
      )}

      <Card>
        <h3 className="card-title">Dispositivos</h3>

        <div className="sync-history__scroll">
          <table className="backup-table sync-history sync-model__table">
            <thead>
              <tr>
                <th scope="col">Dispositivo</th>
                <th scope="col">Marca</th>
                <th scope="col">Atraso</th>
                <th scope="col">Fila</th>
                <th scope="col">Estado</th>
                <th scope="col">Contato</th>
              </tr>
            </thead>
            <tbody>
              {(diagnostics?.devices ?? []).map((device) => (
                <tr key={device.deviceId}>
                  <td>
                    {device.name}
                    {device.current && <span className="sync-history__trigger">este dispositivo</span>}
                    <span className="sync-history__trigger">
                      <code>{shortId(device.deviceId)}</code>
                      {device.appVersion ? ` · ${device.appVersion}` : ""}
                    </span>
                    {device.lastError && <span className="sync-history__trigger">último erro: {device.lastError}</span>}
                  </td>
                  <td>{device.watermark}</td>
                  <td>{device.lag}</td>
                  <td>{device.queueDepth}</td>
                  <td>{device.state ?? "—"}</td>
                  <td>{device.lastHeartbeatAt ? formatRelative(device.lastHeartbeatAt, nowMs) : "nunca"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="sync-model__actions">
        <Button variant="neutral" size="sm" onClick={() => void force()} disabled={forcing}>
          <RefreshCw size={15} strokeWidth={1.8} aria-hidden="true" />
          {forcing ? "Sincronizando…" : "Forçar sincronização completa"}
        </Button>

        {open > 0 && (
          <Button variant="neutral" size="sm" subtle onClick={() => conflictCenter.open()}>
            <GitMerge size={15} strokeWidth={1.8} aria-hidden="true" />
            Revisar conflitos ({open})
          </Button>
        )}

        <p className="sync-model__note" role="status">
          {forced ?? "Lê de novo todos os registros do servidor, traz o que faltar e envia o que só existe aqui. Não substitui nada."}
        </p>
      </div>

      <Card>
        <h3 className="card-title">Histórico do servidor</h3>

        {history.length === 0 ? (
          <p className="study-section__empty sync-empty">{loading ? "Carregando…" : "Nada foi registrado ainda."}</p>
        ) : (
          <div className="sync-history__scroll">
            <table className="backup-table sync-history sync-model__table">
              <thead>
                <tr>
                  <th scope="col">Horário</th>
                  <th scope="col">O que aconteceu</th>
                  <th scope="col">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 20).map((entry, index) => {
                  const text = describe(entry, names);

                  return (
                    <tr key={`${entry.at}-${entry.kind}-${entry.conflictId ?? index}-${index}`}>
                      <td>{formatClock(entry.at, nowMs)}</td>
                      <td>
                        {text.what}
                        <span className="sync-history__trigger">{text.detail}</span>
                      </td>
                      <td>{entry.kind === "sync" ? (entry.status === "success" ? "ok" : (entry.detail ?? "falhou")) : entry.kind === "conflict-resolved" ? "resolvido" : "aberto"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}
