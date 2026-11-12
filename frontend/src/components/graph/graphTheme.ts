// Visual constants for the graph canvas, taken from the design document:
// area hues fill the nodes, knowledge states are drawn as rings around them.
const areaHues: Record<string, string> = {
  fundamentals: "#8E8E96",
  structures: "#E5B567",
  oop: "#6CB4FF",
  collections: "#7BC58A",
  gui: "#F08A9B",
  threads: "#A99BFF",
  jdbc: "#4FC7C0",
  exceptions: "#FF8A5B",
  io: "#C6D35E",
};

const fallbackHue = "#8E8E96";

export function getAreaHue(areaId: string | undefined): string {
  return (areaId && areaHues[areaId]) || fallbackHue;
}

export const stateColors = {
  learned: "#5ED6A0",
  progress: "#4DA3FF",
  review: "#FF9F0A",
  fresh: "#8E8E96",
  connected: "#B6A8FF",
  focus: "#0A84FF",
} as const;
