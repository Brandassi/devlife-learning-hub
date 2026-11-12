import type { DeviceId } from "../identity/identity";
import { asDeviceId } from "../identity/identity";
import {
  createDevice,
  observeDevice,
  renameDevice,
} from "./deviceRegistry";
import type { DeviceEnvironment, DeviceRecord } from "./deviceRegistry";

// Keeps the devices this browser knows. Today that is one: itself. The shape is
// a registry of many so that Sprint 22, which learns about other devices from
// the shared database, adds to the same list instead of reshaping it.
//
// It lives under its own key, which is no part of the learner's data: it is
// never backed up, restored or synchronised, and clearing it only makes this
// browser a new device. It never reads or writes progress, practice, review,
// XP or notes.

const STORAGE_KEY = "devlife.devices.v1";
const HEARTBEAT_MS = 60_000;

export interface DeviceRegistry {
  version: 1;
  currentDeviceId: DeviceId;
  devices: DeviceRecord[];
}

const listeners = new Set<() => void>();
let registry: DeviceRegistry | null = null;
let started = false;
let newlyRegistered = false;

function environment(): DeviceEnvironment {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform ?? "",
    origin: window.location.origin,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
    language: navigator.language ?? "",
  };
}

function randomHex(bytes: number): string {
  const values = new Uint8Array(bytes);

  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    crypto.getRandomValues(values);
  } else {
    values.forEach((_, index) => {
      values[index] = Math.floor(Math.random() * 256);
    });
  }

  return [...values].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function isDevice(value: unknown): value is DeviceRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const device = value as Partial<DeviceRecord>;

  return (
    typeof device.id === "string" &&
    typeof device.name === "string" &&
    typeof device.installationId === "string" &&
    typeof device.fingerprint === "string" &&
    typeof device.firstSeen === "string" &&
    typeof device.lastSeen === "string" &&
    Array.isArray(device.events)
  );
}

function read(): DeviceRegistry | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored: Partial<DeviceRegistry> | null = raw === null ? null : JSON.parse(raw);

    if (
      stored?.version === 1 &&
      typeof stored.currentDeviceId === "string" &&
      Array.isArray(stored.devices) &&
      stored.devices.every(isDevice) &&
      stored.devices.some((device) => device.id === stored.currentDeviceId)
    ) {
      return stored as DeviceRegistry;
    }
  } catch {
    // Unavailable storage or corrupted JSON: this browser registers again.
  }

  return null;
}

function write(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(registry));
  } catch {
    // Quota or privacy mode: the registry still holds while the page is open.
  }
}

function set(next: DeviceRegistry): void {
  registry = next;
  write();
  listeners.forEach((listener) => listener());
}

function replaceCurrent(current: DeviceRecord): DeviceRegistry {
  const base = registry as DeviceRegistry;

  return {
    ...base,
    devices: base.devices.map((device) => (device.id === base.currentDeviceId ? current : device)),
  };
}

// The registry, with this browser registered in it the first time it is asked.
export function getDeviceRegistry(): DeviceRegistry {
  if (registry !== null) {
    return registry;
  }

  const stored = read();

  if (stored !== null) {
    registry = stored;

    return registry;
  }

  const id = asDeviceId(`dev_${randomHex(6)}`);
  const device = createDevice({
    id,
    installationId: randomHex(16),
    env: environment(),
    nowIso: new Date().toISOString(),
  });

  registry = { version: 1, currentDeviceId: id, devices: [device] };
  newlyRegistered = true;
  write();

  return registry;
}

// Whether this page load is what registered the browser (the first time ever,
// or after its storage was cleared). Said once, so it is announced once.
export function takeNewRegistration(): DeviceRecord | null {
  if (!newlyRegistered) {
    return null;
  }

  newlyRegistered = false;

  return getCurrentDevice();
}

export function getCurrentDevice(): DeviceRecord {
  const { devices, currentDeviceId } = getDeviceRegistry();

  return devices.find((device) => device.id === currentDeviceId) ?? devices[0];
}

export function getCurrentDeviceId(): DeviceId {
  return getDeviceRegistry().currentDeviceId;
}

export function subscribeToDevices(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function renameCurrentDevice(name: string): void {
  const current = getCurrentDevice();
  const renamed = renameDevice(current, name, new Date().toISOString());

  if (renamed !== current) {
    getDeviceRegistry();
    set(replaceCurrent(renamed));
  }
}

function touch(): void {
  const seen = observeDevice(getCurrentDevice(), environment(), new Date().toISOString());

  set(replaceCurrent(seen));
}

// Registers this browser and keeps its "last seen" current while the page is
// in use. Called once when the app starts.
export function startDeviceRegistry(): void {
  if (started) {
    return;
  }

  started = true;
  getDeviceRegistry();
  touch();

  window.setInterval(() => {
    if (document.visibilityState === "visible") {
      touch();
    }
  }, HEARTBEAT_MS);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      touch();
    }
  });
}
