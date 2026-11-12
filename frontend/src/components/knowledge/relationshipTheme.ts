import { getAreaHue, stateColors } from "../graph/graphTheme";
import type { ConceptStatus } from "../../types/Concept";

// Same palette as the Graph page: knowledge states are rings, areas are hues.
export const statusRing: Record<ConceptStatus, string> = {
  COMPLETED: stateColors.learned,
  IN_PROGRESS: stateColors.progress,
  NOT_STARTED: stateColors.fresh,
  REVIEW_NEEDED: stateColors.review,
};

export const edgeColor = stateColors.connected;
export const currentColor = stateColors.focus;
export { getAreaHue };
