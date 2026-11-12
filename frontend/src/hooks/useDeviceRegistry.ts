import { useEffect, useState, useSyncExternalStore } from "react";
import { getDeviceRegistry, subscribeToDevices } from "../platform/device/deviceStore";
import type { DeviceRegistry } from "../platform/device/deviceStore";

// The devices this browser knows, and a clock that moves so "last seen" and
// "active" stay true on screen.
export function useDeviceRegistry(): { registry: DeviceRegistry; nowMs: number } {
  const registry = useSyncExternalStore(subscribeToDevices, getDeviceRegistry);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);

    return () => window.clearInterval(timer);
  }, []);

  return { registry, nowMs };
}
