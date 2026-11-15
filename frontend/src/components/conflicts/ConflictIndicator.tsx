import { GitMerge } from "lucide-react";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { conflictCenter } from "../../platform/sync/conflictCenterStore";

// A quiet line in the sidebar, there only while a note waits for a decision. It is not an alarm: nothing was lost
// and everything else keeps synchronizing, so it has no colour of its own, only a small count.
export default function ConflictIndicator() {
  const { mode, openConflicts } = useSyncStatus();

  if (mode === "local" || openConflicts === 0) {
    return null;
  }

  return (
    <button
      type="button"
      className="conflict-indicator"
      onClick={() => conflictCenter.open()}
      aria-haspopup="dialog"
      aria-label={`${openConflicts} ${openConflicts === 1 ? "anotação" : "anotações"} para revisar`}
    >
      <GitMerge size={16} strokeWidth={1.6} aria-hidden="true" />

      <span className="conflict-indicator__label">Conflitos</span>

      <span className="conflict-indicator__count" aria-hidden="true">
        {openConflicts}
      </span>
    </button>
  );
}
