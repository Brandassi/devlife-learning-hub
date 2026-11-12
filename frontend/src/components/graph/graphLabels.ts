export interface LabelCandidate {
  id: string;
  // Screen-space position of the node and the distance from its centre to the
  // point where its label starts.
  x: number;
  y: number;
  offset: number;
  text: string;
  priority: number;
  // Forced labels are always shown, even over others (focus, hovered node).
  forced: boolean;
}

const CHAR_WIDTH = 6.7;
const LABEL_HEIGHT = 16;
const LABEL_PADDING = 6;
const MAX_CHARS = 26;
// Few nodes never crowd each other, so every label stays readable.
const SPARSE_LIMIT = 7;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type { Box as LabelBox };

export function shortLabel(text: string, full: boolean): string {
  return full || text.length <= MAX_CHARS
    ? text
    : `${text.slice(0, MAX_CHARS - 1).trimEnd()}…`;
}

// Labels are placed from the most important one down, and a label that would
// overlap one already placed is hidden. Zooming in frees room, so more appear.
// `reserved` areas (such as the cluster titles) are kept clear of node labels.
export function pickLabels(
  candidates: LabelCandidate[],
  reserved: Box[] = [],
): Set<string> {
  if (candidates.length <= SPARSE_LIMIT) {
    return new Set(candidates.map((candidate) => candidate.id));
  }

  const placed: Box[] = [...reserved];
  const shown = new Set<string>();
  const ordered = [...candidates].sort(
    (a, b) =>
      Number(b.forced) - Number(a.forced) || b.priority - a.priority,
  );

  ordered.forEach((candidate) => {
    const width = candidate.text.length * CHAR_WIDTH + LABEL_PADDING * 2;
    const top = candidate.y + candidate.offset + 6;
    const box: Box = {
      left: candidate.x - width / 2,
      right: candidate.x + width / 2,
      top,
      bottom: top + LABEL_HEIGHT,
    };
    const collides = placed.some(
      (other) =>
        box.left < other.right &&
        box.right > other.left &&
        box.top < other.bottom &&
        box.bottom > other.top,
    );

    if (candidate.forced || !collides) {
      placed.push(box);
      shown.add(candidate.id);
    }
  });

  return shown;
}
