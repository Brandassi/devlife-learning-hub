import type { ConflictRecord, ResolveChoice } from "../../persistence/syncClient";

// A conflict of a note as the person sees it. The server names the sides by who lost the race: `localValue` is the
// text of the device that lost (`deviceId`) and `remoteValue` the text the server holds. For a person looking from a
// device, "mine" is the text of THAT device: the loser's, or, when they look from the other device, the server's.
// Getting this wrong would make "Manter a minha" erase the person's own text, so it is one small pure function.

export interface ConflictView {
  mine: string | null;
  theirs: string | null;
  mineDeviceId: string | null;
  theirsDeviceId: string | null;
  // What to send to the server for "keep mine" and "adopt theirs".
  chooseMine: ResolveChoice;
  chooseTheirs: ResolveChoice;
}

export function viewOf(conflict: ConflictRecord, currentDeviceId: string | null): ConflictView {
  const lost = currentDeviceId !== null && currentDeviceId === conflict.deviceId;

  return lost
    ? {
        mine: conflict.localValue,
        theirs: conflict.remoteValue,
        mineDeviceId: conflict.deviceId,
        theirsDeviceId: conflict.remoteDeviceId,
        chooseMine: "local",
        chooseTheirs: "remote",
      }
    : {
        mine: conflict.remoteValue,
        theirs: conflict.localValue,
        mineDeviceId: conflict.remoteDeviceId,
        theirsDeviceId: conflict.deviceId,
        chooseMine: "remote",
        chooseTheirs: "local",
      };
}

// Newest first.
export function byNewest(conflicts: readonly ConflictRecord[]): ConflictRecord[] {
  return [...conflicts].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
}
