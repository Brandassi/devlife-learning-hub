import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getPlatformHealth } from "../../platform/auth/platformService";
import type { RuntimeStatus } from "../../platform/auth/platformService";
import StatTile from "./StatTile";
import type { Tone } from "./StatTile";

const REFRESH_MS = 10_000;

type Level = "Healthy" | "Warning" | "Error";

const LEVELS: Record<RuntimeStatus, { level: Level; tone: Tone }> = {
  UP: { level: "Healthy", tone: "ok" },
  DOWN: { level: "Error", tone: "bad" },
  DISABLED: { level: "Warning", tone: "warn" },
  UNKNOWN: { level: "Warning", tone: "warn" },
};

const ERROR = LEVELS.DOWN;
const UNKNOWN = LEVELS.UNKNOWN;

function uptime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// The Runtime Status Card (administrators): what the bridge's watchdog sees, from
// GET /api/platform/health. When the bridge itself cannot be asked, that is the
// Error, and everything behind it is unknown.
export default function RuntimeStatusCard() {
  const { data, error } = useServerQuery(getPlatformHealth, REFRESH_MS);
  const unreachable = error !== undefined && data === undefined;
  const bridge = unreachable ? ERROR : data ? LEVELS[data.bridge] : UNKNOWN;
  const of = (status: RuntimeStatus | undefined) => (data && status ? LEVELS[status] : UNKNOWN);
  const stale = error !== undefined && data !== undefined;

  return (
    <section className="runtime-card" aria-labelledby="runtime-card-title" data-testid="runtime-status-card">
      <div className="runtime-card__head">
        <h2 className="home-section-title" id="runtime-card-title">
          Runtime
        </h2>

        <span className="runtime-card__meta">
          {unreachable
            ? describeApiError(error)
            : stale
              ? "Sem resposta agora; mostrando a última leitura."
              : data
                ? `No ar há ${uptime(data.runtime.uptimeSeconds)} · ${data.runtime.failures} falhas · ${data.runtime.recoveries} recuperações · ${data.runtime.reconnections} reconexões`
                : "Verificando…"}
        </span>
      </div>

      <dl className="sync-tiles sync-tiles--three" aria-label="Estado do runtime">
        <StatTile label="Bridge" value={bridge.level} tone={bridge.tone} />
        <StatTile label="Database" value={of(data?.database).level} tone={of(data?.database).tone}
          hint={data?.components.database?.detail} />
        <StatTile label="Authentication" value={of(data?.authentication).level} tone={of(data?.authentication).tone}
          hint={data?.components.authentication?.detail} />
        <StatTile label="Sync" value={of(data?.sync).level} tone={of(data?.sync).tone}
          hint={data?.components.sync?.detail} />
        <StatTile label="Devices" value={of(data?.deviceRegistry).level} tone={of(data?.deviceRegistry).tone}
          hint={data ? `${data.devices} registrados · ${data.activeDevices} ativos` : undefined} />
        <StatTile label="Sessions" value={of(data?.authentication).level} tone={of(data?.authentication).tone}
          hint={data ? `${data.activeSessions} abertas · ${data.users} usuários` : undefined} />
      </dl>

      <dl className="sync-tiles sync-tiles--three" aria-label="Estatísticas de propriedade">
        <StatTile label="Owned Users" value={data?.ownedUsers ?? "—"} hint="usuários com dados de aprendizado" />
        <StatTile label="Owned Devices" value={data?.ownedDevices ?? "—"} hint="dispositivos com dono" />
        <StatTile label="Owned Sessions" value={data?.ownedSessions ?? "—"} hint="sessões abertas de um usuário" />
      </dl>
    </section>
  );
}
