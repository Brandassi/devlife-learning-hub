import PlatformHeader from "../../components/platform/PlatformHeader";
import StatTile from "../../components/platform/StatTile";
import { roleLabels } from "../../components/platform/permissionLabels";
import { useNow } from "../../hooks/useNow";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getOwnership } from "../../platform/auth/platformService";
import { parseEnvironment } from "../../platform/device/deviceRegistry";
import { formatRelative } from "../../platform/sync/format";

const REFRESH_MS = 30_000;

const OPERATIONS = { push: "Envio", pull: "Recebimento" } as const;

// Who owns what: every piece of learning data belongs to a user, every device to a
// user, every session to a user and one of that user's devices. Administrators see
// the counts and the metadata (owners, devices, sessions, the sync trail), never what
// anybody has learned: the learning data itself is only ever served to its owner.
export default function Ownership() {
  const nowMs = useNow();
  const { data, error } = useServerQuery(getOwnership, REFRESH_MS);

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Propriedade"
        subtitle="A quem pertence cada dispositivo, sessão e dado de aprendizado. Só números e metadados: o conteúdo de cada pessoa é só dela."
      />

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      <dl className="sync-tiles sync-tiles--three" aria-label="Totais de propriedade">
        <StatTile label="Usuários com dados" value={data?.totals.ownedUsers ?? "—"} hint="donos de dados de aprendizado" />
        <StatTile label="Dispositivos" value={data?.totals.ownedDevices ?? "—"} hint="cada um com um dono" />
        <StatTile label="Sessões abertas" value={data?.totals.ownedSessions ?? "—"} hint="cada uma de um usuário" />
      </dl>

      <h2 className="home-section-title">Usuários</h2>

      {data && data.users.length === 0 && <p className="study-section__empty">Nenhum usuário.</p>}

      {data && data.users.length > 0 && (
        <div className="users-scroll">
          <table className="users-table">
            <thead>
              <tr>
                <th scope="col">Pessoa</th>
                <th scope="col">Dispositivos</th>
                <th scope="col">Sessões</th>
                <th scope="col">Registros de aprendizado</th>
                <th scope="col">Última sincronização</th>
              </tr>
            </thead>

            <tbody>
              {data.users.map((user) => (
                <tr key={user.userId}>
                  <td data-label="Pessoa">
                    <span className="users-table__name">{user.name}</span>
                    <span className="users-table__meta">
                      @{user.username} · {roleLabels[user.role]}
                      {user.bootstrap && " · administrador inicial"}
                      {user.status === "DISABLED" && " · desativado"}
                    </span>
                  </td>
                  <td data-label="Dispositivos">{user.devices}</td>
                  <td data-label="Sessões">{user.sessions}</td>
                  <td data-label="Registros">{user.records}</td>
                  <td data-label="Última sincronização">{user.lastSyncAt ? formatRelative(user.lastSyncAt, nowMs) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="home-section-title">Dispositivos e seus donos</h2>

      {data && data.devices.length === 0 && <p className="study-section__empty">Nenhum dispositivo registrado.</p>}

      {data && data.devices.length > 0 && (
        <div className="users-scroll">
          <table className="users-table">
            <thead>
              <tr>
                <th scope="col">Dispositivo</th>
                <th scope="col">Dono</th>
                <th scope="col">Navegador</th>
                <th scope="col">Visto</th>
                <th scope="col">Sessões</th>
              </tr>
            </thead>

            <tbody>
              {data.devices.map((device) => {
                const parsed = device.userAgent ? parseEnvironment({ userAgent: device.userAgent, platform: "" }) : null;

                return (
                  <tr key={`${device.ownerUserId}:${device.deviceId}`}>
                    <td data-label="Dispositivo">
                      <span className="users-table__name">{device.name || "Sem nome"}</span>
                      <span className="users-table__meta">
                        <code>{device.deviceId}</code>
                      </span>
                    </td>
                    <td data-label="Dono">@{device.ownerUsername}</td>
                    <td data-label="Navegador">{parsed ? `${parsed.browser} · ${parsed.os}` : "—"}</td>
                    <td data-label="Visto">{formatRelative(device.lastSeenAt, nowMs)}</td>
                    <td data-label="Sessões">{device.openSessions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="home-section-title">Histórico de sincronização</h2>

      {data && data.recentSyncEvents.length === 0 && <p className="study-section__empty">Nenhuma sincronização registrada ainda.</p>}

      {data && data.recentSyncEvents.length > 0 && (
        <div className="users-scroll">
          <table className="users-table">
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Usuário</th>
                <th scope="col">Dispositivo</th>
                <th scope="col">Sessão</th>
                <th scope="col">Operação</th>
                <th scope="col">Registros</th>
              </tr>
            </thead>

            <tbody>
              {data.recentSyncEvents.map((event, index) => (
                <tr key={`${event.at}-${index}`}>
                  <td data-label="Quando">{formatRelative(event.at, nowMs)}</td>
                  <td data-label="Usuário">@{event.username}</td>
                  <td data-label="Dispositivo">{event.deviceId ? <code>{event.deviceId}</code> : "—"}</td>
                  <td data-label="Sessão">{event.sessionId ? <code>{event.sessionId.slice(0, 8)}</code> : "—"}</td>
                  <td data-label="Operação">
                    {OPERATIONS[event.operation]} · {event.section}
                    <span className="users-table__meta">{event.status === "success" ? "concluído" : `falhou${event.detail ? ` (${event.detail})` : ""}`}</span>
                  </td>
                  <td data-label="Registros">{event.records}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
