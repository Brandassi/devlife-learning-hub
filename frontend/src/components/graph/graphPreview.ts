import type { GraphStructure } from "../../types/Graph";
import { getDegrees } from "./graphLayout";

export interface PreviewSelection {
  nodeIds: Set<string>;
  // "source>target" keys of the relations worth drawing.
  edgeKeys: Set<string>;
}

export const edgeKey = (source: string, target: string) => `${source}>${target}`;

// Home shows a handful of concepts, so the relations stay readable.
const HOME_PREVIEW_MAX_NODES = 30;
const AREA_PREVIEW_MAX_NODES = 18;
const FIRST_RING_MAX = 12;
const EDGES_PER_NODE = 1.5;

function getAdjacency(edges: GraphStructure["edges"]): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();

  edges.forEach(({ source, target }) => {
    (adjacency.get(source) ?? adjacency.set(source, new Set()).get(source))?.add(target);
    (adjacency.get(target) ?? adjacency.set(target, new Set()).get(target))?.add(source);
  });

  return adjacency;
}

// Strongest relations first: the ones touching the focus, then the ones between
// well-connected concepts. Only as many are kept as the preview can show.
function pickEdges(
  edges: GraphStructure["edges"],
  nodeIds: Set<string>,
  focusId: string,
  degrees: Map<string, number>,
  firstRing: Set<string>,
): Set<string> {
  const candidates = edges.filter(
    ({ source, target }) => nodeIds.has(source) && nodeIds.has(target),
  );
  const weight = ({ source, target }: GraphStructure["edges"][number]) =>
    (source === focusId || target === focusId ? 1000 : 0) +
    (firstRing.has(source) || firstRing.has(target) ? 100 : 0) +
    Math.min(degrees.get(source) ?? 0, degrees.get(target) ?? 0);
  const limit = Math.ceil(nodeIds.size * EDGES_PER_NODE);

  return new Set(
    [...candidates]
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, Math.max(limit, nodeIds.size - 1))
      .map(({ source, target }) => edgeKey(source, target)),
  );
}

// The focus, the concepts one hop away and the concepts two hops away, nothing
// further. When there are more than the cap, the best connected ones stay.
export function selectFocusedPreview(
  graph: GraphStructure,
  focusId: string,
  maxNodes: number = HOME_PREVIEW_MAX_NODES,
): PreviewSelection {
  const degrees = getDegrees(graph.edges);
  const adjacency = getAdjacency(graph.edges);
  const byDegree = (a: string, b: string) =>
    (degrees.get(b) ?? 0) - (degrees.get(a) ?? 0) || a.localeCompare(b);

  const firstRing = [...(adjacency.get(focusId) ?? [])]
    .sort(byDegree)
    .slice(0, FIRST_RING_MAX);
  const chosen = new Set<string>([focusId, ...firstRing]);
  const ringIds = new Set(firstRing);

  // A second-ring concept is worth more the more first-ring concepts it joins.
  const links = new Map<string, number>();

  firstRing.forEach((id) =>
    adjacency.get(id)?.forEach((next) => {
      if (!chosen.has(next)) {
        links.set(next, (links.get(next) ?? 0) + 1);
      }
    }),
  );

  [...links.keys()]
    .sort((a, b) => (links.get(b) ?? 0) - (links.get(a) ?? 0) || byDegree(a, b))
    .slice(0, Math.max(maxNodes - chosen.size, 0))
    .forEach((id) => chosen.add(id));

  return {
    nodeIds: chosen,
    edgeKeys: pickEdges(graph.edges, chosen, focusId, degrees, ringIds),
  };
}

// The concepts of one area around a focus, nearest first. Relations that leave
// the area are left out, so the preview reads as the area's own learning path.
export function selectAreaPreview(
  graph: GraphStructure,
  areaId: string,
  focusId: string,
  maxNodes: number = AREA_PREVIEW_MAX_NODES,
): PreviewSelection {
  const members = new Set(
    graph.nodes.filter((node) => node.area?.id === areaId).map((node) => node.id),
  );
  const inside = graph.edges.filter(
    ({ source, target }) => members.has(source) && members.has(target),
  );
  const degrees = getDegrees(inside);
  const adjacency = getAdjacency(inside);
  const hops = new Map<string, number>([[focusId, 0]]);
  const queue = [focusId];

  for (let head = 0; head < queue.length; head += 1) {
    adjacency.get(queue[head])?.forEach((next) => {
      if (!hops.has(next)) {
        hops.set(next, (hops.get(queue[head]) as number) + 1);
        queue.push(next);
      }
    });
  }

  const ordered = [...members].sort(
    (a, b) =>
      (hops.get(a) ?? Infinity) - (hops.get(b) ?? Infinity) ||
      (degrees.get(b) ?? 0) - (degrees.get(a) ?? 0) ||
      a.localeCompare(b),
  );
  const chosen = new Set(ordered.slice(0, maxNodes));

  if (members.has(focusId)) {
    chosen.add(focusId);
  }

  return {
    nodeIds: chosen,
    edgeKeys: pickEdges(
      inside,
      chosen,
      focusId,
      degrees,
      adjacency.get(focusId) ?? new Set(),
    ),
  };
}

// Where an area preview centres: the concept the learner would continue with in
// that area (the first one not studied yet), or its best connected concept.
export function pickAreaFocus(
  graph: GraphStructure,
  areaId: string,
  statusById: Record<string, string | undefined>,
): string | undefined {
  const members = graph.nodes.filter((node) => node.area?.id === areaId);
  const next = members.find((node) => statusById[node.id] !== "COMPLETED");

  if (next) {
    return next.id;
  }

  const degrees = getDegrees(graph.edges);

  return [...members].sort(
    (a, b) => (degrees.get(b.id) ?? 0) - (degrees.get(a.id) ?? 0),
  )[0]?.id;
}
