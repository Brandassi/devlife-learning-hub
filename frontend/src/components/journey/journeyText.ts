import { masteryStatusLabels } from "../../i18n/ptBR";
import type { JourneyState } from "../../types/Journey";
import { conceptStatusMeta } from "../../utils/status";

// The wording of the journey. State names are the ones the rest of the app
// already uses (progress status and mastery status).

export const stateLabels: Record<JourneyState, string> = {
  "not-started": conceptStatusMeta.NOT_STARTED.label,
  "in-progress": conceptStatusMeta.IN_PROGRESS.label,
  completed: conceptStatusMeta.COMPLETED.label,
  mastered: masteryStatusLabels.MASTERED,
};

// Order of the legend: from the first state to the last.
export const stateOrder: JourneyState[] = [
  "not-started",
  "in-progress",
  "completed",
  "mastered",
];
