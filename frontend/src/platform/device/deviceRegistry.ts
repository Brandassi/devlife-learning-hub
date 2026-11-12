import type { DeviceId, UserId } from "../identity/identity";

// Devices, as pure rules: what a device record is, how it is fingerprinted and
// named, and when it counts as active. deviceStore.ts keeps the record on this
// browser. No account is needed: a device exists before anyone signs in, and a
// record can be owned by a user later (ownerUserId), which is how Sprint 22
// ties devices to people.
//
// The fingerprint is an identifier, not a credential. It is built from what is
// stable about an installation (the browser, the system, the origin, the time
// zone and language, and a random installation id generated once), so the same
// browser keeps the same fingerprint, a different origin or a cleared storage
// is a different device, and nothing is read that could identify the person.

export interface DeviceEnvironment {
  userAgent: string;
  platform: string;
  origin: string;
  timeZone: string;
  language: string;
}

export interface ParsedEnvironment {
  browser: string;
  browserVersion: string;
  os: string;
}

export type DeviceEventType = "registered" | "renamed" | "environment-changed";

export interface DeviceEvent {
  at: string;
  type: DeviceEventType;
  detail: string | null;
}

export interface DeviceRecord {
  id: DeviceId;
  name: string;
  // Random, generated once when the device is first seen.
  installationId: string;
  fingerprint: string;
  origin: string;
  browser: string;
  browserVersion: string;
  os: string;
  firstSeen: string;
  lastSeen: string;
  // The user the device belongs to; null until accounts exist (Sprint 21/22).
  ownerUserId: UserId | null;
  // The most recent things that happened to the device, newest last.
  events: DeviceEvent[];
}

const MAX_EVENTS = 20;
const MAX_NAME_LENGTH = 40;

// A device seen this recently is active; within a day, idle; else inactive.
export const ACTIVE_WITHIN_MS = 5 * 60_000;
export const IDLE_WITHIN_MS = 24 * 3_600_000;

export function parseEnvironment(env: Pick<DeviceEnvironment, "userAgent" | "platform">): ParsedEnvironment {
  const ua = env.userAgent;
  const match = (pattern: RegExp) => pattern.exec(ua)?.[1]?.split(".")[0] ?? "";
  let browser = "Navegador";
  let browserVersion = "";

  if (/Edg\//.test(ua)) {
    browser = "Edge";
    browserVersion = match(/Edg\/([\d.]+)/);
  } else if (/OPR\//.test(ua)) {
    browser = "Opera";
    browserVersion = match(/OPR\/([\d.]+)/);
  } else if (/Firefox\//.test(ua)) {
    browser = "Firefox";
    browserVersion = match(/Firefox\/([\d.]+)/);
  } else if (/Chrome\//.test(ua)) {
    browser = "Chrome";
    browserVersion = match(/Chrome\/([\d.]+)/);
  } else if (/Safari\//.test(ua)) {
    browser = "Safari";
    browserVersion = match(/Version\/([\d.]+)/);
  }

  const system = `${ua} ${env.platform}`;
  const os = /Windows/.test(system)
    ? "Windows"
    : /Android/.test(system)
      ? "Android"
      : /iPhone|iPad|iPod/.test(system)
        ? "iOS"
        : /Mac/.test(system)
          ? "macOS"
          : /Linux|X11/.test(system)
            ? "Linux"
            : "Sistema desconhecido";

  return { browser, browserVersion, os };
}

// cyrb53: a fast 53-bit string hash. Good for telling devices apart; not a secret.
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);

    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// The browser's version is left out: updating the browser is not a new device.
export function computeFingerprint(env: DeviceEnvironment, installationId: string): string {
  const { browser, os } = parseEnvironment(env);

  return hash([browser, os, env.origin, env.timeZone, env.language, installationId].join("|"));
}

export function defaultDeviceName(parsed: ParsedEnvironment, id: DeviceId): string {
  const tail = id.slice(-4).toUpperCase();

  return `DEVLIFE-${parsed.os}-${parsed.browser}-${tail}`.toUpperCase().replace(/\s+/g, "-");
}

// A name the learner typed: trimmed and bounded; null when there is nothing left.
export function sanitizeDeviceName(name: string): string | null {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);

  return clean === "" ? null : clean;
}

function withEvent(record: DeviceRecord, event: DeviceEvent): DeviceRecord {
  return { ...record, events: [...record.events, event].slice(-MAX_EVENTS) };
}

export function createDevice(input: {
  id: DeviceId;
  installationId: string;
  env: DeviceEnvironment;
  nowIso: string;
}): DeviceRecord {
  const { id, installationId, env, nowIso } = input;
  const parsed = parseEnvironment(env);

  return {
    id,
    name: defaultDeviceName(parsed, id),
    installationId,
    fingerprint: computeFingerprint(env, installationId),
    origin: env.origin,
    browser: parsed.browser,
    browserVersion: parsed.browserVersion,
    os: parsed.os,
    firstSeen: nowIso,
    lastSeen: nowIso,
    ownerUserId: null,
    events: [{ at: nowIso, type: "registered", detail: env.origin }],
  };
}

// The device was seen now. When what the fingerprint is made of changed (another
// time zone, language, system), that is recorded, not hidden.
export function observeDevice(record: DeviceRecord, env: DeviceEnvironment, nowIso: string): DeviceRecord {
  const parsed = parseEnvironment(env);
  const fingerprint = computeFingerprint(env, record.installationId);
  const seen: DeviceRecord = {
    ...record,
    lastSeen: nowIso,
    browser: parsed.browser,
    browserVersion: parsed.browserVersion,
    os: parsed.os,
    origin: env.origin,
    fingerprint,
  };

  return fingerprint === record.fingerprint
    ? seen
    : withEvent(seen, { at: nowIso, type: "environment-changed", detail: null });
}

export function renameDevice(record: DeviceRecord, name: string, nowIso: string): DeviceRecord {
  const clean = sanitizeDeviceName(name);

  return clean === null || clean === record.name
    ? record
    : withEvent({ ...record, name: clean }, { at: nowIso, type: "renamed", detail: clean });
}

export type DeviceStatus = "active" | "idle" | "inactive";

// The device being used right now is active while its page is visible and idle
// while it is hidden; any other is judged by when it was last seen.
export function deviceStatus(
  record: DeviceRecord,
  nowMs: number,
  current: { visible: boolean } | null,
): DeviceStatus {
  if (current !== null) {
    return current.visible ? "active" : "idle";
  }

  const age = nowMs - Date.parse(record.lastSeen);

  return age <= ACTIVE_WITHIN_MS ? "active" : age <= IDLE_WITHIN_MS ? "idle" : "inactive";
}
