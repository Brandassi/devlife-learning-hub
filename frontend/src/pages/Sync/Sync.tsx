import HealthChecks from "../../components/sync/HealthChecks";
import HealthSummary from "../../components/sync/HealthSummary";
import HistoryTable from "../../components/sync/HistoryTable";
import DeviceCard from "../../components/sync/DeviceCard";
import ManualActions from "../../components/sync/ManualActions";
import SyncModelPanel from "../../components/sync/SyncModelPanel";
import SyncStatusGrid from "../../components/sync/SyncStatusGrid";
import Breadcrumb from "../../components/ui/Breadcrumb";
import { useSyncCenter } from "../../hooks/useSyncCenter";
import { can } from "../../platform/identity/permissions";
import { formatRelative } from "../../platform/sync/format";
import { paths } from "../../routes";

// Synchronization: whether the learner's data is kept safe and in step, which
// device this is, and what happened when. It explains; it does not change how
// anything is studied.
export default function Sync() {
  const center = useSyncCenter();
  const { session, probe, devices, nowMs } = center;

  if (!can(session, "sync:view")) {
    return (
      <>
        <Breadcrumb items={[{ label: "Plataforma", to: paths.platform }]} />
        <h1 className="page-title">Sincronização</h1>
        <p className="study-section__empty">Você não tem acesso a esta página.</p>
      </>
    );
  }

  return (
    <div className="sync">
      <Breadcrumb items={[{ label: "Plataforma", to: paths.platform }]} />

      <h1 className="page-title">Sincronização</h1>

      <p className="page-subtitle">
        Onde seus dados ficam, se estão em dia com o MySQL, qual é este dispositivo e o que foi
        sincronizado.
      </p>

      <HealthSummary
        health={center.health}
        checkedAgo={probe ? formatRelative(new Date(probe.at).toISOString(), nowMs) : null}
        probing={center.probing}
        onCheck={() => void center.refresh()}
      />

      <SyncStatusGrid center={center} />

      <div className="sync-grid">
        <HealthChecks checks={center.health.checks} probe={probe} />
        <ManualActions center={center} />
      </div>

      <SyncModelPanel nowMs={nowMs} />

      <h2 className="home-section-title">Dispositivos</h2>

      <div className="sync-devices">
        {devices.devices.map((device) => (
          <DeviceCard
            key={device.id}
            device={device}
            current={device.id === devices.currentDeviceId}
            session={session}
            nowMs={nowMs}
          />
        ))}
      </div>

      <p className="stat__hint sync-note">
        Cada navegador e cada endereço (por exemplo <code>localhost</code> e <code>127.0.0.1</code>)
        é um dispositivo diferente, porque guardam os dados separadamente.
      </p>

      <h2 className="home-section-title">Histórico</h2>

      <HistoryTable history={center.history} nowMs={nowMs} />
    </div>
  );
}
