import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  beginDrag as startPhysicsDrag,
  createPhysicsEngine,
  dragTo as movePhysicsDrag,
  endDrag as endPhysicsDrag,
  settleNow,
} from "./graphPhysics";
import type { PhysicsEngine } from "./graphPhysics";
import { settleLayout, snapshot } from "./graphSimulation";
import type { GraphStructure } from "../../types/Graph";
import type { WorldPoint } from "./graphSimulation";

const STORAGE_PREFIX = "devlife.graph.layout.v1:";

type Positions = ReadonlyMap<string, WorldPoint>;

interface StoredLayout {
  positions: Record<string, [number, number]>;
  pinned: string[];
}

interface Baseline {
  positions: Positions;
  pinned: ReadonlySet<string>;
}

interface LayoutState {
  owner: Baseline;
  frameKey: string;
  positions: Positions;
  pinned: ReadonlySet<string>;
  frame: Positions;
  moving: boolean;
}

interface Engine {
  owner: Baseline;
  physics: PhysicsEngine;
}

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface GraphLayout {
  // Live positions, updated while the simulation moves.
  positions: Positions;
  // Positions the camera is framed on. They only change when the view changes
  // or the user asks to fit, so dragging a node never moves the camera.
  frame: Positions;
  pinned: ReadonlySet<string>;
  // True while the layout is being dragged or is still settling.
  moving: boolean;
  beginDrag: (id: string, point: WorldPoint) => void;
  dragTo: (id: string, point: WorldPoint) => void;
  endDrag: (id: string) => void;
  refit: () => void;
  reset: () => void;
}

function readStored(
  storageKey: string,
  ids: Set<string>,
): { positions: Map<string, WorldPoint>; pinned: Set<string> } | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + storageKey);

    if (!raw) {
      return null;
    }

    const stored = JSON.parse(raw) as Partial<StoredLayout>;
    const positions = new Map<string, WorldPoint>();

    Object.entries(stored.positions ?? {}).forEach(([id, point]) => {
      if (
        ids.has(id) &&
        Array.isArray(point) &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1])
      ) {
        positions.set(id, { x: point[0], y: point[1] });
      }
    });

    const pinned = new Set(
      (Array.isArray(stored.pinned) ? stored.pinned : []).filter(
        (id) => positions.has(id),
      ),
    );

    return positions.size > 0 ? { positions, pinned } : null;
  } catch {
    return null;
  }
}

function writeStored(
  storageKey: string,
  positions: Positions,
  pinned: ReadonlySet<string>,
) {
  const stored: StoredLayout = { positions: {}, pinned: [...pinned] };

  positions.forEach((point, id) => {
    stored.positions[id] = [
      Math.round(point.x * 10) / 10,
      Math.round(point.y * 10) / 10,
    ];
  });

  try {
    window.localStorage.setItem(STORAGE_PREFIX + storageKey, JSON.stringify(stored));
  } catch {
    // Storage can be full or blocked; the layout then simply is not remembered.
  }
}

function clearStored(storageKey: string) {
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + storageKey);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

// What the user left behind wins over the computed layout; any concept the
// saved layout does not know about keeps its computed position.
function loadBaseline(graph: GraphStructure, storageKey?: string): Baseline {
  const computed = settleLayout(graph);
  const stored = storageKey
    ? readStored(storageKey, new Set(graph.nodes.map((node) => node.id)))
    : null;

  if (!stored) {
    return { positions: computed, pinned: new Set() };
  }

  return {
    positions: new Map(
      graph.nodes.map((node) => [
        node.id,
        stored.positions.get(node.id) ?? (computed.get(node.id) as WorldPoint),
      ]),
    ),
    pinned: stored.pinned,
  };
}

function seed(owner: Baseline, frameKey: string): LayoutState {
  return {
    owner,
    frameKey,
    positions: owner.positions,
    pinned: owner.pinned,
    frame: owner.positions,
    moving: false,
  };
}

// storageKey: when given, dragged positions are remembered across reloads.
// frameKey: changes whenever the visible scope changes, which reframes the camera.
export function useGraphLayout(
  graph: GraphStructure,
  storageKey: string | undefined,
  frameKey: string,
): GraphLayout {
  const [epoch, setEpoch] = useState(0);
  const baseline = useMemo(
    () => loadBaseline(graph, storageKey),
    // The epoch forces a reload from storage after a reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, storageKey, epoch],
  );
  const [store, setStore] = useState<LayoutState>(() => seed(baseline, frameKey));
  const engine = useRef<Engine | null>(null);

  let current = store;

  if (store.owner !== baseline) {
    current = seed(baseline, frameKey);
    setStore(current);
  } else if (store.frameKey !== frameKey) {
    current = { ...store, frameKey, frame: store.positions };
    setStore(current);
  }

  const persist = useCallback(
    (active: Engine) => {
      if (storageKey) {
        writeStored(storageKey, snapshot(active.physics.nodes), active.physics.userPinned);
      }
    },
    [storageKey],
  );

  const publish = useCallback(
    (active: Engine, moving?: boolean) =>
      setStore((previous) =>
        previous.owner === active.owner
          ? {
              ...previous,
              positions: snapshot(active.physics.nodes),
              ...(moving === undefined ? {} : { moving }),
            }
          : previous,
      ),
    [],
  );

  const ensureEngine = useCallback((): Engine => {
    if (engine.current?.owner === baseline) {
      return engine.current;
    }

    engine.current?.physics.simulation.stop();

    const created: Engine = {
      owner: baseline,
      physics: createPhysicsEngine(graph, baseline.positions, baseline.pinned),
    };

    created.physics.simulation
      .on("tick", () => publish(created))
      .on("end", () => {
        publish(created, false);
        persist(created);
      })
      .stop();

    engine.current = created;

    return created;
  }, [baseline, graph, persist, publish]);

  const beginDrag = useCallback(
    (id: string, point: WorldPoint) => {
      const active = ensureEngine();

      startPhysicsDrag(active.physics, id, point);
      setStore((previous) =>
        previous.owner === baseline ? { ...previous, moving: true } : previous,
      );

      // Without motion only the held concept follows the pointer.
      if (prefersReducedMotion()) {
        active.physics.simulation.stop();
      }
    },
    [baseline, ensureEngine],
  );

  const dragTo = useCallback(
    (id: string, point: WorldPoint) => {
      const active = ensureEngine();

      movePhysicsDrag(active.physics, id, point);

      if (prefersReducedMotion()) {
        const node = active.physics.byId.get(id);

        if (node) {
          node.x = point.x;
          node.y = point.y;
        }

        publish(active);
      }
    },
    [ensureEngine, publish],
  );

  const endDrag = useCallback(
    (id: string) => {
      const active = ensureEngine();

      endPhysicsDrag(active.physics, id);

      // Without motion, the network settles at once instead of animating.
      if (prefersReducedMotion()) {
        settleNow(active.physics);
        publish(active, false);
      }

      // Saved right away in case the page closes before the layout settles.
      persist(active);
      setStore((previous) =>
        previous.owner === baseline
          ? { ...previous, pinned: new Set(active.physics.userPinned) }
          : previous,
      );
    },
    [baseline, ensureEngine, persist, publish],
  );

  const refit = useCallback(
    () =>
      setStore((previous) => ({ ...previous, frame: previous.positions })),
    [],
  );

  const reset = useCallback(() => {
    engine.current?.physics.simulation.stop();
    engine.current = null;

    if (storageKey) {
      clearStored(storageKey);
    }

    setEpoch((value) => value + 1);
  }, [storageKey]);

  useEffect(() => {
    // Saves what the user is looking at, even if they leave mid-settle.
    const flush = () => {
      const active = engine.current;

      if (active && storageKey) {
        writeStored(storageKey, snapshot(active.physics.nodes), active.physics.userPinned);
      }
    };

    window.addEventListener("pagehide", flush);

    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
      engine.current?.physics.simulation.stop();
    };
  }, [storageKey]);

  return {
    positions: current.positions,
    frame: current.frame,
    pinned: current.pinned,
    moving: current.moving,
    beginDrag,
    dragTo,
    endDrag,
    refit,
    reset,
  };
}
