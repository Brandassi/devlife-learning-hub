import DeviceCard from "../../components/sync/DeviceCard";
import PlatformHeader from "../../components/platform/PlatformHeader";
import { roleLabels } from "../../components/platform/permissionLabels";
import { useAuth } from "../../hooks/useAuth";
import { useDeviceRegistry } from "../../hooks/useDeviceRegistry";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getServerDevices } from "../../platform/auth/platformService";
import { parseEnvironment } from "../../platform/device/deviceRegistry";
import { formatRelative } from "../../platform/sync/format";

const REFRESH_MS = 30_000;

// Devices: this browser, and every browser that has signed in to the platform,
// as the server saw them. A device appears when a session is opened on it, and
// "active" means a session was seen in the last few minutes.
export default function Devices() {
  const { session } = useAuth();
  const { registry, nowMs } = useDeviceRegistry();
  const { data: sessions, error } = useServerQuery(getServerDevices, REFRESH_MS);

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Dispositivos"
        subtitle="Os navegadores que entraram no DevLife: o que está em uso agora e quem entrou em cada um."
      />

      <h2 className="home-section-title">Este navegador</h2>

      <div className="sync-devices">
        {registry.devices.map((device) => (
          <DeviceCard
            key={device.id}
            device={device}
            current={device.id === registry.currentDeviceId}
            session={session}
            nowMs={nowMs}
          />
        ))}
      </div>

      <h2 className="home-section-title">Sessões no servidor</h2>

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      {sessions && sessions.length === 0 && <p className="study-section__empty">Nenhuma sessão recente.</p>}

      {sessions && sessions.length > 0 && (
        <div className="users-scroll">
          <table className="users-table">
            <thead>
              <tr>
                <th scope="col">Dispositivo</th>
                <th scope="col">Pessoa</th>
                <th scope="col">Navegador</th>
                <th scope="col">Visto</th>
                <th scope="col">Status</th>
              </tr>
            </thead>

            <tbody>
              {sessions.map((item) => {
                const parsed = item.userAgent ? parseEnvironment({ userAgent: item.userAgent, platform: "" }) : null;

                return (
                  <tr key={item.sessionId}>
                    <td data-label="Dispositivo">
                      <code>{item.deviceId ?? "—"}</code>
                      {item.deviceId === registry.currentDeviceId && <span className="chip">Este navegador</span>}
                    </td>
                    <td data-label="Pessoa">
                      <span className="users-table__name">@{item.username}</span>
                      <span className="users-table__meta">{roleLabels[item.role]}</span>
                    </td>
                    <td data-label="Navegador">{parsed ? `${parsed.browser} · ${parsed.os}` : "—"}</td>
                    <td data-label="Visto">{formatRelative(item.lastSeenAt, nowMs)}</td>
                    <td data-label="Status">
                      <span className="users-status" data-status={item.active ? "ACTIVE" : item.open ? "IDLE" : "DISABLED"}>
                        <span className="users-status__dot" aria-hidden="true" />
                        {item.active ? "Ativo" : item.open ? "Sessão aberta" : "Encerrada"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
