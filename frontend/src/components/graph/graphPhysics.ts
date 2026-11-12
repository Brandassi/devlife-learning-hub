import type { Force, ForceLink } from "d3-force";
import type { GraphStructure } from "../../types/Graph";
import { createLayoutSimulation } from "./graphSimulation";
import type {
  LayoutLink,
  LayoutNode,
  LayoutSimulation,
  WorldPoint,
} from "./graphSimulation";

// Heat kept while a concept is held, and the burst it gets when released so the
// network reorganises around everything the user has placed.
const DRAG_ALPHA = 0.3;
const RELEASE_ALPHA = 0.4;
const SETTLE_ALPHA_DECAY = 0.055;
// No concept may travel faster than this per tick, whatever the forces say.
const MAX_SPEED = 26;
// Extra stiffness of a link by its hop distance from the dragged concept, so the
// direct neighbours are pulled along and the second ring follows partially.
const LINK_PULL = [6, 2.8, 1.5];
// Share of its motion a concept keeps each tick, by hop distance from the
// nearest dragged or placed concept. Distant concepts only drift gently.
const MOBILITY = [1, 1, 0.94, 0.88, 0.8];
const FAR_MOBILITY = 0.7;
const DETACHED_MOBILITY = 0.6;
// Pull back towards where each concept was when the drag began, by hop distance.
// Close concepts are free to rearrange, distant ones barely leave their place.
const HOME_PULL = [0, 0, 0.05, 0.16, 0.34];
const FAR_HOME_PULL = 0.5;

export interface PhysicsEngine {
  simulation: LayoutSimulation;
  nodes: LayoutNode[];
  byId: Map<string, LayoutNode>;
  neighbors: Map<string, string[]>;
  // Concepts the user placed by hand; they stay where they were left.
  userPinned: Set<string>;
  dragged: string | null;
  // Hop distance from the dragged concept.
  dragHops: Map<string, number>;
  // Hop distance from the nearest dragged or placed concept.
  anchorHops: Map<string, number>;
  // Where every concept was when the current drag began.
  home: Map<string, WorldPoint>;
}

function hopsFrom(
  neighbors: Map<string, string[]>,
  sources: Iterable<string>,
): Map<string, number> {
  const hops = new Map<string, number>();
  const queue: string[] = [];

  for (const source of sources) {
    hops.set(source, 0);
    queue.push(source);
  }

  for (let head = 0; head < queue.length; head += 1) {
    const id = queue[head];
    const hop = hops.get(id) as number;

    (neighbors.get(id) ?? []).forEach((next) => {
      if (!hops.has(next)) {
        hops.set(next, hop + 1);
        queue.push(next);
      }
    });
  }

  return hops;
}

function mobilityAt(hop: number | undefined, hasAnchors: boolean): number {
  if (!hasAnchors) {
    return 1;
  }

  if (hop === undefined) {
    return DETACHED_MOBILITY;
  }

  return MOBILITY[hop] ?? FAR_MOBILITY;
}

function forceMobility(engine: () => PhysicsEngine): Force<LayoutNode, LayoutLink> {
  let nodes: LayoutNode[] = [];

  function force() {
    const { anchorHops } = engine();
    const hasAnchors = anchorHops.size > 0;

    for (const node of nodes) {
      const keep = mobilityAt(anchorHops.get(node.id), hasAnchors);
      const vx = (node.vx ?? 0) * keep;
      const vy = (node.vy ?? 0) * keep;
      const speed = Math.hypot(vx, vy);
      const limit = speed > MAX_SPEED ? MAX_SPEED / speed : 1;

      node.vx = vx * limit;
      node.vy = vy * limit;
    }
  }

  force.initialize = (initial: LayoutNode[]) => {
    nodes = initial;
  };

  return force;
}

function forceHome(engine: () => PhysicsEngine): Force<LayoutNode, LayoutLink> {
  let nodes: LayoutNode[] = [];

  function force(alpha: number) {
    const { anchorHops, home } = engine();

    if (anchorHops.size === 0) {
      return;
    }

    for (const node of nodes) {
      const rest = home.get(node.id);

      if (!rest || node.fx != null) {
        continue;
      }

      const hop = anchorHops.get(node.id);
      const pull = hop === undefined ? FAR_HOME_PULL : (HOME_PULL[hop] ?? FAR_HOME_PULL);

      node.vx = (node.vx ?? 0) + (rest.x - (node.x ?? 0)) * pull * alpha;
      node.vy = (node.vy ?? 0) + (rest.y - (node.y ?? 0)) * pull * alpha;
    }
  }

  force.initialize = (initial: LayoutNode[]) => {
    nodes = initial;
  };

  return force;
}

function applyLinkStiffness(engine: PhysicsEngine) {
  const link = engine.simulation.force("link") as ForceLink<LayoutNode, LayoutLink>;

  link.strength((item) => {
    const source = (item.source as LayoutNode).id;
    const target = (item.target as LayoutNode).id;
    const hop = Math.min(
      engine.dragHops.get(source) ?? Infinity,
      engine.dragHops.get(target) ?? Infinity,
    );

    return item.strength * (Number.isFinite(hop) ? (LINK_PULL[hop] ?? 1) : 1);
  });
}

export function createPhysicsEngine(
  graph: GraphStructure,
  start: ReadonlyMap<string, WorldPoint>,
  pinned: ReadonlySet<string>,
): PhysicsEngine {
  const { simulation, nodes } = createLayoutSimulation(graph, start);
  const neighbors = new Map<string, string[]>();

  graph.edges.forEach(({ source, target }) => {
    neighbors.set(source, [...(neighbors.get(source) ?? []), target]);
    neighbors.set(target, [...(neighbors.get(target) ?? []), source]);
  });

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const userPinned = new Set([...pinned].filter((id) => byId.has(id)));

  userPinned.forEach((id) => {
    const node = byId.get(id) as LayoutNode;

    node.fx = node.x;
    node.fy = node.y;
  });

  const engine: PhysicsEngine = {
    simulation,
    nodes,
    byId,
    neighbors,
    userPinned,
    dragged: null,
    dragHops: new Map(),
    anchorHops: hopsFrom(neighbors, userPinned),
    home: new Map(),
  };

  simulation
    .alphaDecay(SETTLE_ALPHA_DECAY)
    .force("home", forceHome(() => engine))
    .force("mobility", forceMobility(() => engine));

  applyLinkStiffness(engine);

  return engine;
}

export function beginDrag(engine: PhysicsEngine, id: string, point: WorldPoint) {
  const node = engine.byId.get(id);

  if (!node) {
    return;
  }

  engine.dragged = id;
  engine.home = new Map(
    engine.nodes.map((item) => [item.id, { x: item.x ?? 0, y: item.y ?? 0 }]),
  );
  engine.dragHops = hopsFrom(engine.neighbors, [id]);
  engine.anchorHops = hopsFrom(engine.neighbors, [id, ...engine.userPinned]);
  applyLinkStiffness(engine);

  node.fx = point.x;
  node.fy = point.y;
  engine.simulation.alphaTarget(DRAG_ALPHA).restart();
}

export function dragTo(engine: PhysicsEngine, id: string, point: WorldPoint) {
  const node = engine.byId.get(id);

  if (node) {
    node.fx = point.x;
    node.fy = point.y;
  }
}

// The released concept stays where it was dropped, and the network is warmed up
// once so everything around it settles into its new surroundings.
export function endDrag(engine: PhysicsEngine, id: string) {
  engine.userPinned.add(id);
  engine.dragged = null;
  engine.dragHops = new Map();
  engine.anchorHops = hopsFrom(engine.neighbors, engine.userPinned);
  applyLinkStiffness(engine);

  engine.simulation
    .alphaTarget(0)
    .alpha(Math.max(engine.simulation.alpha(), RELEASE_ALPHA))
    .restart();
}

// Used when motion is reduced: the same result, reached without animating.
export function settleNow(engine: PhysicsEngine) {
  engine.simulation.stop();

  while (engine.simulation.alpha() > engine.simulation.alphaMin()) {
    engine.simulation.tick();
  }
}
