import type { GraphEdge, GraphStructure } from "../../types/Graph";

export function getDegrees(edges: GraphEdge[]): Map<string, number> {
  const degrees = new Map<string, number>();

  edges.forEach(({ source, target }) => {
    degrees.set(source, (degrees.get(source) ?? 0) + 1);
    degrees.set(target, (degrees.get(target) ?? 0) + 1);
  });

  return degrees;
}

export function getNeighborhood(
  graph: GraphStructure,
  focusId: string,
  radius: number,
): GraphStructure {
  const distanceById = new Map<string, number>([[focusId, 0]]);
  const queue = [focusId];

  while (queue.length > 0) {
    const currentId = queue.shift() as string;
    const distance = distanceById.get(currentId) as number;

    if (distance >= radius) {
      continue;
    }

    graph.edges.forEach((edge) => {
      const neighborId =
        edge.source === currentId
          ? edge.target
          : edge.target === currentId
            ? edge.source
            : null;

      if (neighborId !== null && !distanceById.has(neighborId)) {
        distanceById.set(neighborId, distance + 1);
        queue.push(neighborId);
      }
    });
  }

  return {
    nodes: graph.nodes.filter((node) => distanceById.has(node.id)),
    edges: graph.edges.filter(
      (edge) => distanceById.has(edge.source) && distanceById.has(edge.target),
    ),
  };
}

// Undirected hop distance from the focus; unreachable nodes are absent.
export function getDistances(
  graph: GraphStructure,
  focusId: string,
): Map<string, number> {
  const distances = new Map<string, number>([[focusId, 0]]);
  const queue = [focusId];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    const distance = distances.get(current) as number;

    graph.edges.forEach((edge) => {
      const neighbor =
        edge.source === current
          ? edge.target
          : edge.target === current
            ? edge.source
            : null;

      if (neighbor !== null && !distances.has(neighbor)) {
        distances.set(neighbor, distance + 1);
        queue.push(neighbor);
      }
    });
  }

  return distances;
}
