import { persistenceConfig } from "../../persistence/config";
import { probeHealth } from "./healthClient";
import type { HealthProbe } from "./healthClient";

// Where this browser can actually reach the bridge.
//
// The bridge listens on this machine's loopback; the page may be opened somewhere that cannot
// reach that port directly (a remote or WSL workspace where only the page's port is forwarded,
// another host name, a blocked port). The dev server proxies /api to the bridge, so the page's
// own origin is a second way in that needs no extra port.
//
// Both are asked at the same time and the configured one wins when it answers. When it does
// not and the page's origin does, the page switches to it by itself. No setting to change.

export interface ApiResolution {
  configured: string;
  resolved: string;
  // configured: as set. same-origin: the page's own origin (through the dev proxy). unresolved: neither answered.
  via: "configured" | "same-origin" | "unresolved";
  probes: HealthProbe[];
}

const PROBE_MS = 2_500;

let last: ApiResolution | null = null;

export function lastApiResolution(): ApiResolution | null {
  return last;
}

export async function resolveApiUrl(timeoutMs: number = PROBE_MS): Promise<ApiResolution> {
  const configured = persistenceConfig.configuredApiUrl;
  const origin = (window.location?.origin ?? configured).replace(/\/+$/, "");

  const originProbe = await probeHealth(origin, timeoutMs);
  if (originProbe.health !== null) {
    persistenceConfig.apiUrl = origin;
    last = {
      configured,
      resolved: origin,
      via: origin === configured ? "configured" : "same-origin",
      probes: [originProbe],
    };
    return last;
  }

  if (origin === configured) {
    persistenceConfig.apiUrl = configured;
    last = { configured, resolved: configured, via: "unresolved", probes: [originProbe] };
    return last;
  }

  const configuredProbe = await probeHealth(configured, timeoutMs);
  const probes = [originProbe, configuredProbe];
  if (configuredProbe.health !== null) {
    persistenceConfig.apiUrl = configured;
    last = { configured, resolved: configured, via: "configured", probes };
    return last;
  }

  persistenceConfig.apiUrl = configured;
  last = { configured, resolved: configured, via: "unresolved", probes };
  return last;
}
