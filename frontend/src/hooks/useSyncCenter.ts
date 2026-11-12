import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SyncStatus } from "../persistence/syncService";
import { getDeviceRegistry, subscribeToDevices } from "../platform/device/deviceStore";
import type { DeviceRegistry } from "../platform/device/deviceStore";
import type { PlatformSession } from "../platform/identity/identity";
import { healthOf, probeSync } from "../platform/sync/syncCenterService";
import type { SyncProbe } from "../platform/sync/syncCenterService";
import { getSyncHistory, subscribeToSyncHistory } from "../platform/sync/syncHistory";
import type { SyncAuditEntry } from "../platform/sync/syncHistory";
import type { SyncHealth } from "../platform/sync/syncHealth";
import { useSyncStatus } from "./useSyncStatus";
import { usePlatformSession } from "./useAuth";

const PROBE_EVERY_MS = 20_000;
const CLOCK_EVERY_MS = 15_000;

export interface SyncCenter {
  status: SyncStatus;
  probe: SyncProbe | null;
  probing: boolean;
  health: SyncHealth;
  history: readonly SyncAuditEntry[];
  devices: DeviceRegistry;
  session: PlatformSession;
  nowMs: number;
  refresh: () => Promise<void>;
}

// Everything the Sync Center shows, kept current: the engine's status, a
// periodic read-only probe of the bridge and the database, the history, the
// devices and the platform session.
export function useSyncCenter(): SyncCenter {
  const status = useSyncStatus();
  const history = useSyncExternalStore(subscribeToSyncHistory, getSyncHistory, getSyncHistory);
  const devices = useSyncExternalStore(subscribeToDevices, getDeviceRegistry, getDeviceRegistry);
  const [probe, setProbe] = useState<SyncProbe | null>(null);
  const [probing, setProbing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    setProbing(true);

    try {
      setProbe(await probeSync());
    } finally {
      setProbing(false);
      setNowMs(Date.now());
    }
  }, []);

  // On entering, and whenever the engine says something changed.
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);

    return () => window.clearTimeout(timer);
  }, [refresh, status.state, status.lastSyncedAt]);

  useEffect(() => {
    const probeTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, PROBE_EVERY_MS);
    const clockTimer = window.setInterval(() => setNowMs(Date.now()), CLOCK_EVERY_MS);

    return () => {
      window.clearInterval(probeTimer);
      window.clearInterval(clockTimer);
    };
  }, [refresh]);

  const health = useMemo(() => healthOf(probe, status, nowMs), [probe, status, nowMs]);
  const session = usePlatformSession();

  return { status, probe, probing, health, history, devices, session, nowMs, refresh };
}
