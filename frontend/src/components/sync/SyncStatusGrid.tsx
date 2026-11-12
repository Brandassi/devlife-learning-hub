import type { SyncCenter } from "../../hooks/useSyncCenter";
import { formatRelative } from "../../platform/sync/format";
import { connectionLabels, modeLabels } from "./syncText";

function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ok" | "warn" | "bad" | "idle";
}) {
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

const connectionTone = { online: "ok", offline: "bad", unknown: "idle", disabled: "idle" } as const;

// The five things worth knowing first: where the data is kept, whether the
// database and the bridge answer, when it last synchronized, and what waits.
export default function SyncStatusGrid({ center }: { center: SyncCenter }) {
  const { status, probe, nowMs } = center;
  const mode = modeLabels[status.mode];
  const local = status.mode === "local";
  const pending = probe?.pendingRecords ?? null;

  return (
    <dl className="sync-tiles" aria-label="Estado da sincronização">
      <Tile label="Modo de armazenamento" value={mode.title} hint={mode.detail} />

      <Tile
        label="Banco de dados"
        value={probe ? connectionLabels[probe.database] : local ? "Desativado" : "Verificando…"}
        tone={probe ? connectionTone[probe.database] : "idle"}
        hint={probe?.database === "unknown" ? "Não dá para saber sem o bridge" : undefined}
      />

      <Tile
        label="Bridge"
        value={probe ? connectionLabels[probe.bridge] : local ? "Desativado" : "Verificando…"}
        tone={probe ? connectionTone[probe.bridge] : "idle"}
      />

      <Tile
        label="Última sincronização"
        value={local ? "Não se aplica" : formatRelative(status.lastSyncedAt, nowMs)}
        hint={
          status.lastSyncedAt
            ? new Date(status.lastSyncedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" })
            : undefined
        }
      />

      <Tile
        label="Alterações pendentes"
        value={local ? "—" : pending === null ? "—" : String(pending)}
        tone={local || pending === null ? "idle" : pending === 0 ? "ok" : "warn"}
        hint={
          local
            ? undefined
            : pending === null
              ? "Não dá para comparar com o MySQL agora"
              : pending === 0
                ? "O MySQL tem tudo o que o navegador tem"
                : "registros que o MySQL ainda não recebeu"
        }
      />
    </dl>
  );
}
