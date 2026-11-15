import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";
import type {
  Force,
  Simulation,
  SimulationLinkDatum,
  SimulationNodeDatum,
} from "d3-force";
import type { GraphStructure } from "../../types/Graph";
import { getDegrees } from "./graphLayout";

export interface WorldPoint {
  x: number;
  y: number;
}

export interface LayoutNode extends SimulationNodeDatum {
  id: string;
  areaId: string;
  radius: number;
}

export interface LayoutLink extends SimulationLinkDatum<LayoutNode> {
  distance: number;
  strength: number;
}

export type LayoutSimulation = Simulation<LayoutNode, LayoutLink>;

const NO_AREA = "none";
const RING_ALLOWANCE = 6;
const NODE_CLEARANCE = 8;
const LINK_DISTANCE = 74;
const CLUSTER_GAP = 100;
const ANCHOR_STRENGTH = 0.06;
// The canvas is wider than tall, so the areas are spread on a slightly wide ellipse.
const ANCHOR_ASPECT = 1.15;
const CLEARANCE_MARGIN = 10;
const CLEARANCE_STRENGTH = 12;
const CLEARANCE_BELOW_ALPHA = 0.25;
// The clearance eases in over this much alpha so it never kicks in as a sudden jolt.
const CLEARANCE_RAMP = 0.2;

const HUB_MIN_DEGREE = 4;
const HUB_EXTRA_RADIUS = 4;

// Concepts grow with their connections, and the best connected one of each area
// (its hub) is larger still, so the hierarchy reads at a glance.
export function getNodeRadius(degree: number, hub: boolean = false): number {
  return 9 + Math.min(Math.sqrt(degree) * 3.2, 13) + (hub ? HUB_EXTRA_RADIUS : 0);
}

export function getHubIds(graph: GraphStructure): Set<string> {
  const degrees = new Map<string, number>();

  graph.edges.forEach(({ source, target }) => {
    degrees.set(source, (degrees.get(source) ?? 0) + 1);
    degrees.set(target, (degrees.get(target) ?? 0) + 1);
  });

  const best = new Map<string, string>();

  graph.nodes.forEach((node) => {
    const area = node.area?.id ?? NO_AREA;
    const current = best.get(area);
    const degree = degrees.get(node.id) ?? 0;
    const currentDegree = current === undefined ? -1 : (degrees.get(current) ?? 0);

    if (degree > currentDegree || (degree === currentDegree && current !== undefined && node.id < current)) {
      best.set(area, node.id);
    }
  });

  return new Set(
    [...best.values()].filter((id) => (degrees.get(id) ?? 0) >= HUB_MIN_DEGREE),
  );
}

function hash(text: string): number {
  let value = 0;

  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) % 9973;
  }

  return value / 9973;
}

function clusterRadius(size: number): number {
  return 42 * Math.sqrt(size) + 40;
}

// One anchor per area on a ring. Areas that share many relations are chained
// next to each other, and each one gets an arc as long as its own diameter, so
// clusters start apart instead of being pulled across the whole canvas.
function getAreaAnchors(graph: GraphStructure): Map<string, WorldPoint> {
  const areaOf = new Map(
    graph.nodes.map((node) => [node.id, node.area?.id ?? NO_AREA]),
  );
  const sizes = new Map<string, number>();

  graph.nodes.forEach((node) => {
    const area = areaOf.get(node.id) as string;

    sizes.set(area, (sizes.get(area) ?? 0) + 1);
  });

  const areas = [...sizes.keys()];
  const anchors = new Map<string, WorldPoint>();

  if (areas.length === 1) {
    anchors.set(areas[0], { x: 0, y: 0 });
    return anchors;
  }

  const weights = new Map<string, number>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  graph.edges.forEach(({ source, target }) => {
    const a = areaOf.get(source);
    const b = areaOf.get(target);

    if (a !== undefined && b !== undefined && a !== b) {
      weights.set(pairKey(a, b), (weights.get(pairKey(a, b)) ?? 0) + 1);
    }
  });

  const weight = (a: string, b: string) => weights.get(pairKey(a, b)) ?? 0;
  const total = (area: string) =>
    areas.reduce((sum, other) => sum + (other === area ? 0 : weight(area, other)), 0);

  const first = areas.reduce((best, area) => (total(area) > total(best) ? area : best));
  const chain = [first];
  const remaining = new Set(areas.filter((area) => area !== first));

  while (remaining.size > 0) {
    let pick = "";
    let atFront = false;
    let best = -1;

    remaining.forEach((area) => {
      const toBack = weight(area, chain[chain.length - 1]);
      const toFront = weight(area, chain[0]);
      const score = Math.max(toBack, toFront);

      if (score > best) {
        best = score;
        pick = area;
        atFront = toFront > toBack;
      }
    });

    remaining.delete(pick);

    if (atFront) {
      chain.unshift(pick);
    } else {
      chain.push(pick);
    }
  }

  const radii = chain.map((area) => clusterRadius(sizes.get(area) as number));

  if (chain.length === 2) {
    const half = (radii[0] + radii[1] + CLUSTER_GAP) / 2;

    anchors.set(chain[0], { x: -half, y: 0 });
    anchors.set(chain[1], { x: half, y: 0 });
    return anchors;
  }

  const arcs = radii.map((radius) => radius * 2 + CLUSTER_GAP);
  const ringRadius = arcs.reduce((sum, arc) => sum + arc, 0) / (2 * Math.PI);
  let travelled = 0;

  chain.forEach((area, index) => {
    const angle = (travelled + arcs[index] / 2) / ringRadius - Math.PI / 2;

    anchors.set(area, {
      x: Math.cos(angle) * ringRadius * ANCHOR_ASPECT,
      y: Math.sin(angle) * ringRadius,
    });
    travelled += arcs[index];
  });

  return anchors;
}

// An edge running through a third node reads as a relation that does not exist.
// While the layout cools, such nodes are nudged off the line. It only acts late
// so it refines the clusters instead of distorting them.
function forceEdgeClearance(links: LayoutLink[]): Force<LayoutNode, LayoutLink> {
  let nodes: LayoutNode[] = [];

  function force(alpha: number) {
    const ramp = Math.min(1, (CLEARANCE_BELOW_ALPHA - alpha) / CLEARANCE_RAMP);

    if (ramp <= 0) {
      return;
    }

    for (const link of links) {
      const a = link.source;
      const b = link.target;

      if (typeof a !== "object" || typeof b !== "object") {
        continue;
      }

      const ax = a.x ?? 0;
      const ay = a.y ?? 0;
      const dx = (b.x ?? 0) - ax;
      const dy = (b.y ?? 0) - ay;
      const lengthSquared = dx * dx + dy * dy;

      if (lengthSquared < 1) {
        continue;
      }

      for (const node of nodes) {
        if (node === a || node === b) {
          continue;
        }

        const along = (((node.x ?? 0) - ax) * dx + ((node.y ?? 0) - ay) * dy) / lengthSquared;

        if (along <= 0 || along >= 1) {
          continue;
        }

        let offsetX = (node.x ?? 0) - (ax + along * dx);
        let offsetY = (node.y ?? 0) - (ay + along * dy);
        let distance = Math.hypot(offsetX, offsetY);
        const clearance = node.radius + RING_ALLOWANCE + CLEARANCE_MARGIN;

        if (distance >= clearance) {
          continue;
        }

        if (distance < 1e-6) {
          offsetX = -dy;
          offsetY = dx;
          distance = Math.sqrt(lengthSquared);
        }

        const push =
          ((clearance - distance) / distance) * alpha * CLEARANCE_STRENGTH * ramp;

        node.vx = (node.vx ?? 0) + offsetX * push;
        node.vy = (node.vy ?? 0) + offsetY * push;
        a.vx = (a.vx ?? 0) - offsetX * push * (1 - along) * 0.5;
        a.vy = (a.vy ?? 0) - offsetY * push * (1 - along) * 0.5;
        b.vx = (b.vx ?? 0) - offsetX * push * along * 0.5;
        b.vy = (b.vy ?? 0) - offsetY * push * along * 0.5;
      }
    }
  }

  force.initialize = (initial: LayoutNode[]) => {
    nodes = initial;
  };

  return force;
}

// start: positions to resume from (a saved or already settled layout).
export function createLayoutSimulation(
  graph: GraphStructure,
  start?: ReadonlyMap<string, WorldPoint>,
): { simulation: LayoutSimulation; nodes: LayoutNode[]; links: LayoutLink[] } {
  const anchors = getAreaAnchors(graph);
  const degrees = getDegrees(graph.edges);
  const hubs = getHubIds(graph);
  const areaOf = new Map(
    graph.nodes.map((node) => [node.id, node.area?.id ?? NO_AREA]),
  );

  const nodes = graph.nodes.map<LayoutNode>((node) => {
    const areaId = areaOf.get(node.id) as string;
    const anchor = anchors.get(areaId) as WorldPoint;
    const known = start?.get(node.id);
    const angle = hash(node.id) * Math.PI * 2;
    const distance = 20 + hash(`${node.id}:r`) * clusterRadius(1) * 1.6;

    return {
      id: node.id,
      areaId,
      radius: getNodeRadius(degrees.get(node.id) ?? 0, hubs.has(node.id)),
      x: known?.x ?? anchor.x + Math.cos(angle) * distance,
      y: known?.y ?? anchor.y + Math.sin(angle) * distance,
    };
  });

  const known = new Set(nodes.map((node) => node.id));
  const links = graph.edges
    .filter((edge) => known.has(edge.source) && known.has(edge.target))
    .map<LayoutLink>((edge) => {
      const sourceDegree = degrees.get(edge.source) ?? 1;
      const targetDegree = degrees.get(edge.target) ?? 1;
      const crossArea = areaOf.get(edge.source) !== areaOf.get(edge.target);
      const base = Math.min(0.6, 1.4 / Math.min(sourceDegree, targetDegree));

      return {
        source: edge.source,
        target: edge.target,
        distance:
          LINK_DISTANCE +
          5 * Math.sqrt(Math.max(sourceDegree, targetDegree)) +
          (crossArea ? 70 : 0),
        strength: Math.max(0.04, crossArea ? base * 0.3 : base),
      };
    });

  const simulation = forceSimulation<LayoutNode, LayoutLink>(nodes)
    .force(
      "link",
      forceLink<LayoutNode, LayoutLink>(links)
        .id((node) => node.id)
        .distance((link) => link.distance)
        .strength((link) => link.strength),
    )
    .force(
      "charge",
      forceManyBody<LayoutNode>()
        .strength((node) => -(190 + node.radius * 14))
        .distanceMax(550)
        .theta(1.1),
    )
    .force(
      "collide",
      forceCollide<LayoutNode>(
        (node) => node.radius + RING_ALLOWANCE + NODE_CLEARANCE + 4,
      ).strength(0.92),
    )
    .force(
      "x",
      forceX<LayoutNode>((node) => (anchors.get(node.areaId) as WorldPoint).x).strength(
        ANCHOR_STRENGTH,
      ),
    )
    .force(
      "y",
      forceY<LayoutNode>((node) => (anchors.get(node.areaId) as WorldPoint).y).strength(
        ANCHOR_STRENGTH,
      ),
    )
    .force("clearance", forceEdgeClearance(links))
    .alphaDecay(0.028)
    .velocityDecay(0.38)
    .stop();

  return { simulation, nodes, links };
}

export function snapshot(nodes: LayoutNode[]): Map<string, WorldPoint> {
  return new Map(nodes.map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]));
}

const settled = new Map<string, Map<string, WorldPoint>>();

// Bump whenever the forces or their parameters change, so saved layouts are recomputed.
const LAYOUT_VERSION = 1;
const CACHE_PREFIX = "devlife.graph.base.v1:";
// Small graphs settle in a few milliseconds, so only large ones are worth caching.
const CACHE_MIN_NODES = 60;

function signature(graph: GraphStructure): string {
  return [
    LAYOUT_VERSION,
    graph.nodes.map((node) => `${node.id}:${node.area?.id ?? ""}`).join(","),
    graph.edges
      .map((edge) => `${edge.source}>${edge.target}:${edge.type}`)
      .join(","),
  ].join("|");
}

function hashText(text: string): string {
  let value = 5381;

  for (let index = 0; index < text.length; index += 1) {
    value = ((value << 5) + value + text.charCodeAt(index)) | 0;
  }

  return (value >>> 0).toString(36);
}

function readCached(key: string, ids: string[]): Map<string, WorldPoint> | null {
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + key);
    const stored = raw ? (JSON.parse(raw) as Record<string, [number, number]>) : null;

    if (!stored) {
      return null;
    }

    const positions = new Map<string, WorldPoint>();

    for (const id of ids) {
      const point = stored[id];

      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
        return null;
      }

      positions.set(id, { x: point[0], y: point[1] });
    }

    return positions;
  } catch {
    return null;
  }
}

function writeCached(key: string, positions: Map<string, WorldPoint>) {
  const stored: Record<string, [number, number]> = {};

  positions.forEach((point, id) => {
    stored[id] = [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10];
  });

  try {
    window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(stored));
  } catch {
    // Without storage the layout is simply recomputed on the next visit.
  }
}

// Deterministic: the same graph always settles to the same picture, so the
// layout is stable between visits and shared by every view of the network.
// Settling takes a few hundred milliseconds, so the result is kept in memory
// and in localStorage, and only the first visit pays for it.
export function settleLayout(graph: GraphStructure): Map<string, WorldPoint> {
  const key = hashText(signature(graph));
  const cached = settled.get(key);

  if (cached) {
    return cached;
  }

  const cacheable = graph.nodes.length >= CACHE_MIN_NODES;
  const stored = cacheable
    ? readCached(
        key,
        graph.nodes.map((node) => node.id),
      )
    : null;

  if (stored) {
    settled.set(key, stored);
    return stored;
  }

  const { simulation, nodes } = createLayoutSimulation(graph);

  while (simulation.alpha() > simulation.alphaMin()) {
    simulation.tick();
  }

  const positions = snapshot(nodes);

  settled.set(key, positions);

  if (cacheable) {
    writeCached(key, positions);
  }

  return positions;
}
