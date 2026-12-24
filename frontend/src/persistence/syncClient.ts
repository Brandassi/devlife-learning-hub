import { persistenceConfig } from "./config";
import { request } from "./MySqlStorageProvider";

// The bridge's sync API (sync model v3): see StorageApiServer.routeSync.

export interface SyncChange {
  seq: number;
  section: string;
  key: string;
  kind: "UPSERT" | "DELETE";
  version: number;
  deviceId: string | null;
  value: unknown;
}

export interface SyncOperation {
  opId: string;
  section: string;
  key: string;
  kind: "UPSERT" | "DELETE";
  baseVersion: number;
  value?: unknown;
}

type OperationStatus = "APPLIED" | "MERGED" | "CONFLICT" | "DUPLICATE" | "NOOP" | "REJECTED";

export interface OperationResult {
  opId: string;
  section: string;
  key: string;
  status: OperationStatus;
  version: number;
  seq?: number;
  // What the device must adopt when its own value did not win.
  value?: unknown;
  conflictId?: number;
  error?: string;
}

export interface ChangesPage {
  headSeq: number;
  epoch: number;
  resyncRequired: boolean;
  changes: SyncChange[];
  hasMore: boolean;
  watermark: number;
}

export interface PushResponse extends ChangesPage {
  results: OperationResult[];
  applied: number;
  conflicts: number;
}

export interface SnapshotResponse {
  headSeq: number;
  epoch: number;
  watermark: number;
  records: Array<{ section: string; key: string; version: number; value: unknown }>;
}

// A conflict of a note, as the server keeps it. localValue is the text of the device that LOST (deviceId); remoteValue
// is the text the server holds. Which of the two is "mine" depends on the device that is looking: see noteConflicts.ts.
export interface ConflictRecord {
  id: number;
  section: string;
  key: string;
  rule: string;
  state: "DETECTED" | "RESOLVED" | "DISMISSED";
  createdAt: string;
  deviceId: string | null;
  remoteDeviceId: string | null;
  baseVersion: number;
  serverVersion: number;
  localValue: string | null;
  remoteValue: string | null;
  resolvedValue: string | null;
  resolution: string | null;
  resolvedAt: string | null;
}

export type ResolveChoice = "local" | "remote" | "custom";

export interface ResolveResponse {
  conflictId: number;
  section: string;
  key: string;
  status: OperationStatus;
  version: number;
  // What the record is now.
  value: unknown;
  headSeq: number;
}

interface DeviceDiagnostics {
  deviceId: string;
  name: string;
  current: boolean;
  lastSeenAt: string | null;
  watermark: number;
  lag: number;
  lastActiveAt: string | null;
  lastHeartbeatAt: string | null;
  lastPullAt: string | null;
  lastPushAt: string | null;
  state: string | null;
  queueDepth: number;
  appVersion: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface SyncDiagnosticsResponse {
  currentDeviceId: string | null;
  headSeq: number;
  minSeq: number;
  epoch: number;
  serverTime: string;
  records: number;
  changes: number;
  openConflicts: number;
  resolvedConflicts: number;
  devicesCount: number;
  lastHeartbeatAt: string | null;
  devices: DeviceDiagnostics[];
}

export interface HistoryEntry {
  at: string;
  kind: "sync" | "conflict-detected" | "conflict-resolved";
  deviceId: string | null;
  remoteDeviceId?: string | null;
  operation?: string;
  section: string;
  status?: string;
  records?: number;
  detail?: string | null;
  conflictId?: number;
  key?: string;
  rule?: string;
  resolution?: string;
}

export interface HeartbeatResponse {
  headSeq: number;
  epoch: number;
  serverTime: string;
  behind: boolean;
  pendingConflicts: number;
}

const SYNC_TIMEOUT_MS = 20_000;
const json = { "Content-Type": "application/json" };
const url = (path: string) => `${persistenceConfig.apiUrl}/api/sync/${path}`;

const httpSyncClient = {
  async heartbeat(body: { watermark: number; queueDepth: number; state: string; appVersion: string; lastError?: string | null }): Promise<HeartbeatResponse> {
    return (await request(url("heartbeat"), { method: "POST", headers: json, body: JSON.stringify(body), timeoutMs: 6_000 })) as HeartbeatResponse;
  },

  async snapshot(): Promise<SnapshotResponse> {
    return (await request(url("snapshot"), { timeoutMs: SYNC_TIMEOUT_MS })) as SnapshotResponse;
  },

  async changes(since: number, epoch: number | null): Promise<ChangesPage> {
    const query = `since=${since}${epoch === null ? "" : `&epoch=${epoch}`}&limit=200`;

    return (await request(url(`changes?${query}`), { timeoutMs: SYNC_TIMEOUT_MS })) as ChangesPage;
  },

  async conflicts(state: "DETECTED" | "RESOLVED"): Promise<ConflictRecord[]> {
    const body = (await request(url(`conflicts?state=${state}`), { timeoutMs: 8_000 })) as { conflicts?: ConflictRecord[] };

    return body.conflicts ?? [];
  },

  async resolve(id: number, body: { choice: ResolveChoice; value?: string }): Promise<ResolveResponse> {
    return (await request(url(`conflicts/${id}/resolve`), { method: "POST", headers: json, body: JSON.stringify(body), timeoutMs: SYNC_TIMEOUT_MS })) as ResolveResponse;
  },

  async diagnostics(): Promise<SyncDiagnosticsResponse> {
    return (await request(url("diagnostics"), { timeoutMs: 8_000 })) as SyncDiagnosticsResponse;
  },

  async history(device: string | null, limit: number): Promise<HistoryEntry[]> {
    const query = `limit=${limit}${device === null ? "" : `&device=${encodeURIComponent(device)}`}`;
    const body = (await request(url(`history?${query}`), { timeoutMs: 8_000 })) as { history?: HistoryEntry[] };

    return body.history ?? [];
  },

  async push(body: { since: number; epoch: number | null; queueDepth: number; state: string; ops: SyncOperation[] }): Promise<PushResponse> {
    return (await request(url("push"), { method: "POST", headers: json, body: JSON.stringify(body), timeoutMs: SYNC_TIMEOUT_MS })) as PushResponse;
  },
};

export type SyncClient = typeof httpSyncClient;

// The Java bridge, or (firebase mode) Cloud Firestore: the same records, versions and conflict rules either way.
// Loaded on first use: the Firebase SDK is not part of what a local or MySQL build runs.
const loadFirestoreClient = async () => (await import("./firestore/firestoreSyncClient")).firestoreSyncClient;

const lazyFirestoreClient: SyncClient = {
  heartbeat: async (body) => (await loadFirestoreClient()).heartbeat(body),
  snapshot: async () => (await loadFirestoreClient()).snapshot(),
  changes: async (since, epoch) => (await loadFirestoreClient()).changes(since, epoch),
  conflicts: async (state) => (await loadFirestoreClient()).conflicts(state),
  resolve: async (id, body) => (await loadFirestoreClient()).resolve(id, body),
  diagnostics: async () => (await loadFirestoreClient()).diagnostics(),
  history: async (device, limit) => (await loadFirestoreClient()).history(device, limit),
  push: async (body) => (await loadFirestoreClient()).push(body),
};

export const syncClient: SyncClient = persistenceConfig.mode === "firebase" ? lazyFirestoreClient : httpSyncClient;
