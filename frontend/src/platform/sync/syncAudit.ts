import { persistenceConfig } from "../../persistence/config";
import { subscribeToSyncEvents } from "../../persistence/syncService";
import { getPlatformSession } from "../identity/session";
import { recordSyncEvent } from "./syncHistory";

// Connects the synchronization engine to the history: every operation the
// engine announces is recorded with who, where and under which session. The
// engine knows nothing about it. Called once, before the engine starts, so the
// first synchronization of a page load is recorded too.

let started = false;

export function startSyncAudit(): void {
  if (started) {
    return;
  }

  started = true;

  subscribeToSyncEvents((event) => {
    const session = getPlatformSession();

    recordSyncEvent(event, {
      mode: persistenceConfig.mode,
      userId: session.userId,
      deviceId: session.deviceId,
      sessionId: session.id,
    });
  });
}
