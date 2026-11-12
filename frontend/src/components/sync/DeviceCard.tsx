import { useState } from "react";
import type { FormEvent } from "react";
import { deviceStatus } from "../../platform/device/deviceRegistry";
import type { DeviceRecord } from "../../platform/device/deviceRegistry";
import { renameCurrentDevice } from "../../platform/device/deviceStore";
import { can } from "../../platform/identity/permissions";
import { fullName } from "../../platform/identity/identity";
import type { PlatformSession } from "../../platform/identity/identity";
import { formatDay, formatRelative } from "../../platform/sync/format";
import Button from "../ui/Button";
import Card from "../ui/Card";
import { deviceStatusLabels } from "./syncText";

// One device: what identifies it, when it was first and last seen, and whether
// it is active, and whose it is: every device belongs to one user.
export default function DeviceCard({
  device,
  current,
  session,
  nowMs,
}: {
  device: DeviceRecord;
  current: boolean;
  session: PlatformSession;
  nowMs: number;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(device.name);
  const status = deviceStatus(device, nowMs, current ? { visible: document.visibilityState === "visible" } : null);
  const mayRename = current && can(session, "device:rename-own");
  // The signed-in user owns the browser they are using (the server binds it to them when
  // they sign in); other devices carry their owner.
  const owner =
    current && session.user
      ? `${fullName(session.user)} (@${session.user.username})`
      : (device.ownerUserId ?? "Sem proprietário registrado");

  function save(event: FormEvent) {
    event.preventDefault();
    renameCurrentDevice(name);
    setEditing(false);
  }

  return (
    <Card>
      <div className="sync-device__head">
        <div className="sync-device__title">
          {editing ? (
            <form className="sync-device__rename" onSubmit={save}>
              <label className="visually-hidden" htmlFor="device-name">
                Nome do dispositivo
              </label>
              <input
                id="device-name"
                className="sync-device__input"
                value={name}
                maxLength={40}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
              <Button type="submit" size="sm" variant="primary">
                Salvar
              </Button>
              <Button
                size="sm"
                variant="neutral"
                onClick={() => {
                  setName(device.name);
                  setEditing(false);
                }}
              >
                Cancelar
              </Button>
            </form>
          ) : (
            <>
              <h3 className="card-title">{device.name}</h3>
              {current && <span className="chip">Este dispositivo</span>}
            </>
          )}
        </div>

        <span className="sync-device__status" data-status={status}>
          <span className="sync-device__dot" aria-hidden="true" />
          {deviceStatusLabels[status]}
        </span>
      </div>

      <dl className="sync-device__facts">
        <div>
          <dt>ID do dispositivo</dt>
          <dd>
            <code>{device.id}</code>
          </dd>
        </div>
        <div>
          <dt>Primeiro acesso</dt>
          <dd>{formatDay(device.firstSeen)}</dd>
        </div>
        <div>
          <dt>Último acesso</dt>
          <dd>{formatRelative(device.lastSeen, nowMs)}</dd>
        </div>
        <div>
          <dt>Origem</dt>
          <dd>
            <code>{device.origin}</code>
          </dd>
        </div>
        <div>
          <dt>Navegador e sistema</dt>
          <dd>
            {device.browser}
            {device.browserVersion && ` ${device.browserVersion}`} · {device.os}
          </dd>
        </div>
        <div>
          <dt>Impressão digital</dt>
          <dd>
            <code>{device.fingerprint}</code>
          </dd>
        </div>
        <div>
          <dt>Proprietário</dt>
          <dd>{owner}</dd>
        </div>
      </dl>

      {mayRename && !editing && (
        <div className="sync-device__actions">
          <Button size="sm" variant="neutral" onClick={() => setEditing(true)}>
            Renomear
          </Button>
        </div>
      )}
    </Card>
  );
}
