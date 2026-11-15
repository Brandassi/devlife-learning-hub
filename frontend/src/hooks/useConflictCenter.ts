import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { fetchSyncDiagnostics, refreshConflicts } from "../persistence/syncService";
import type { ConflictRecord } from "../persistence/syncClient";
import { conflictCenter } from "../platform/sync/conflictCenterStore";
import { byNewest } from "../platform/sync/noteConflicts";
import { useSyncStatus } from "./useSyncStatus";

export function useConflictCenterState() {
  return useSyncExternalStore(conflictCenter.subscribe, conflictCenter.get);
}

export interface ConflictData {
  conflicts: ConflictRecord[];
  // The device ids of this user, with their names, and which one this is.
  deviceNames: Map<string, string>;
  currentDeviceId: string | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
}

interface Loaded {
  conflicts: ConflictRecord[];
  deviceNames: Map<string, string>;
  currentDeviceId: string | null;
}

async function load(): Promise<Loaded> {
  const [open, diagnostics] = await Promise.all([refreshConflicts(), fetchSyncDiagnostics()]);

  return {
    conflicts: byNewest(open),
    deviceNames: new Map(diagnostics.devices.map((device) => [device.deviceId, device.name])),
    currentDeviceId: diagnostics.currentDeviceId,
  };
}

// The open conflicts of the signed-in user, loaded while the drawer is open and kept fresh as the count changes.
export function useConflicts(enabled: boolean): ConflictData {
  const { openConflicts } = useSyncStatus();
  const [data, setData] = useState<Loaded>({ conflicts: [], deviceNames: new Map(), currentDeviceId: null });
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let current = true;

    load().then(
      (value) => {
        if (current) {
          setData(value);
          setFailed(false);
          setLoaded(true);
        }
      },
      () => {
        if (current) {
          setFailed(true);
          setLoaded(true);
        }
      },
    );

    return () => {
      current = false;
    };
  }, [enabled, openConflicts, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  return { ...data, loading: enabled && !loaded, failed, reload };
}
