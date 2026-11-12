import { Locate, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { ConceptStatus } from "../../types/Concept";
import type { GraphData } from "../../types/Graph";
import { conceptStatusMeta } from "../../utils/status";
import Button from "../ui/Button";
import { getAreaHue, stateColors } from "./graphTheme";
import { getDegrees, getDistances } from "./graphLayout";
import { pickLabels, shortLabel } from "./graphLabels";
import type { LabelBox, LabelCandidate } from "./graphLabels";
import { getHubIds, getNodeRadius } from "./graphSimulation";
import type { WorldPoint } from "./graphSimulation";
import { useGraphLayout } from "./useGraphLayout";

interface GraphCanvasProps {
  graph: GraphData;
  visibleIds: Set<string>;
  focusId: string | undefined;
  highlightAreaId?: string;
  statusById: Record<string, ConceptStatus>;
  insetLeft: number;
  insetRight: number;
  centerOnFocus: boolean;
  overview?: boolean;
  compact?: boolean;
  viewKey: string;
  // Remembers dragged node positions across reloads under this name.
  layoutKey?: string;
  caption?: string;
  onSelect: (conceptId: string) => void;
}

type Anchor = "auto" | "fit" | "focus";

interface UserView {
  key: string;
  anchor: Anchor;
  dx: number;
  dy: number;
  zoom: number;
}

const PAD_X = 70;
const PAD_Y = 90;
const COMPACT_PAD_X = 48;
const COMPACT_PAD_Y = 44;
const CONTROLS_RESERVE = 24;
const PREVIEW_ASPECT = 1.6;
const COMPACT_FOCUS_WEIGHT = 0.15;
const MAX_STRETCH = 2.4;
const MIN_ZOOM = 0.12;
const MAX_ZOOM = 3.2;
const MIN_FIT_ZOOM = 0.2;
const MIN_USER_ZOOM = 0.5;
const MAX_USER_ZOOM = 4;
const ZOOM_STEP = 1.4;
const FOCUS_ZOOM = 1.45;
const FOCUS_SCALE = 1.7;
const CURRENT_SCALE = 1.45;
const DONE_SCALE = 0.86;
const DONE_OPACITY = 0.72;
const DRAG_THRESHOLD = 4;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function stretchHorizontally(
  positions: ReadonlyMap<string, WorldPoint>,
  factor: number,
): ReadonlyMap<string, WorldPoint> {
  if (factor === 1) {
    return positions;
  }

  return new Map(
    [...positions].map(([id, point]) => [id, { x: point.x * factor, y: point.y }]),
  );
}

interface Cluster {
  areaId: string;
  title: string;
  x: number;
  y: number;
  radius: number;
}

const CLUSTER_PADDING = 34;

// A soft disc behind each area makes the groups readable at a glance. It follows
// the 90th-percentile distance so a single far-off concept does not inflate it.
function buildClusters(
  graph: GraphData,
  visibleIds: Set<string>,
  positions: ReadonlyMap<string, WorldPoint>,
): Cluster[] {
  const groups = new Map<string, { title: string; points: WorldPoint[] }>();

  graph.nodes.forEach((node) => {
    const point = positions.get(node.id);

    if (!node.area || !point || !visibleIds.has(node.id)) return;

    const group = groups.get(node.area.id) ?? {
      title: node.area.title,
      points: [],
    };

    group.points.push(point);
    groups.set(node.area.id, group);
  });

  return [...groups]
    .filter(([, group]) => group.points.length >= 2)
    .map(([areaId, group]) => {
      const x = group.points.reduce((sum, p) => sum + p.x, 0) / group.points.length;
      const y = group.points.reduce((sum, p) => sum + p.y, 0) / group.points.length;
      const distances = group.points
        .map((p) => Math.hypot(p.x - x, p.y - y))
        .sort((a, b) => a - b);

      return {
        areaId,
        title: group.title,
        x,
        y,
        radius:
          distances[Math.floor((distances.length - 1) * 0.9)] + CLUSTER_PADDING,
      };
    });
}

function useElementSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const observer = useRef<ResizeObserver | null>(null);

  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();

    if (element) {
      observer.current = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;

        setSize((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height },
        );
      });
      observer.current.observe(element);
    }
  }, []);

  return { ref, size };
}

export default function GraphCanvas({
  graph,
  visibleIds,
  focusId,
  highlightAreaId,
  statusById,
  insetLeft,
  insetRight,
  centerOnFocus,
  overview = false,
  compact = false,
  viewKey,
  layoutKey,
  caption,
  onSelect,
}: GraphCanvasProps) {
  const sheenId = useId();
  const glowId = useId();
  const currentGlowId = useId();
  const { ref, size } = useElementSize();
  const restView = (key: string): UserView => ({
    key,
    anchor: "auto",
    dx: 0,
    dy: 0,
    zoom: 1,
  });
  const [view, setView] = useState<UserView>(() => restView(viewKey));
  const svgRef = useRef<SVGSVGElement | null>(null);
  const width = size.width;
  const height = size.height;
  const ready = width > 0 && height > 0;
  const [hoveredId, setHoveredId] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string>();
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(
    null,
  );
  const moved = useRef(false);

  const user: UserView = view.key === viewKey ? view : restView(viewKey);

  const update = useCallback(
    (change: (current: UserView) => Partial<UserView>) =>
      setView((previous) => {
        const current =
          previous.key === viewKey ? previous : restView(viewKey);

        return { ...current, ...change(current), key: viewKey };
      }),
    [viewKey],
  );

  useEffect(() => {
    const element = svgRef.current;

    if (!element || compact) {
      return;
    }

    // Scroll over the canvas zooms it, like a map; pinch arrives as ctrl+wheel.
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      update((current) => ({
        zoom: clamp(
          current.zoom * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)),
          MIN_USER_ZOOM,
          MAX_USER_ZOOM,
        ),
      }));
    };

    element.addEventListener("wheel", handleWheel, { passive: false });

    return () => element.removeEventListener("wheel", handleWheel);
  }, [compact, update, ready]);

  const layout = useGraphLayout(graph, layoutKey, viewKey);
  // Previews are much wider than tall, so their layout is spread sideways.
  const stretch =
    compact && height > 0 ? clamp(width / height / PREVIEW_ASPECT, 1, MAX_STRETCH) : 1;
  const world = useMemo(
    () => stretchHorizontally(layout.positions, stretch),
    [layout.positions, stretch],
  );
  const frame = useMemo(
    () => stretchHorizontally(layout.frame, stretch),
    [layout.frame, stretch],
  );
  const distances = useMemo(
    () => (focusId ? getDistances(graph, focusId) : new Map<string, number>()),
    [graph, focusId],
  );

  const links = useMemo(() => {
    const areaById = new Map(graph.nodes.map((n) => [n.id, n.area?.id]));
    const degree = getDegrees(graph.edges);
    const bridges = new Set<string>();

    graph.edges.forEach(({ source, target }) => {
      if (areaById.get(source) !== areaById.get(target)) {
        bridges.add(source);
        bridges.add(target);
      }
    });

    return { areaById, degree, bridges, hubs: getHubIds(graph) };
  }, [graph]);

  if (width === 0 || height === 0) {
    return <div ref={ref} className="graph-canvas" />;
  }

  // The camera is framed on `frame`, not on the live positions, so a node being
  // dragged or the layout settling never moves the view.
  const visiblePoints = graph.nodes
    .filter((node) => visibleIds.has(node.id))
    .flatMap((node) => {
      const point = frame.get(node.id);
      return point ? [point] : [];
    });
  const focusPoint = focusId ? world.get(focusId) : undefined;
  const framedFocus = focusId ? frame.get(focusId) : undefined;

  // Only what is visible is framed, wherever it sits in the shared layout.
  const framed = visiblePoints.length > 0 ? visiblePoints : [{ x: 0, y: 0 }];
  const minX = Math.min(...framed.map((p) => p.x));
  const maxX = Math.max(...framed.map((p) => p.x));
  const minY = Math.min(...framed.map((p) => p.y));
  const maxY = Math.max(...framed.map((p) => p.y));

  const boxCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  // Previews favour showing everything over keeping the focus in the middle.
  const focusWeight = compact ? COMPACT_FOCUS_WEIGHT : 0.6;
  // The focus lands near the middle; the visible extent pulls the camera
  // just enough to keep outer concepts clear of the floating panels.
  const center =
    user.anchor === "focus" && framedFocus
      ? framedFocus
      : user.anchor === "auto" && centerOnFocus && framedFocus
        ? {
            x: framedFocus.x * focusWeight + boxCenter.x * (1 - focusWeight),
            y: framedFocus.y * focusWeight + boxCenter.y * (1 - focusWeight),
          }
        : boxCenter;
  const halfWidth = Math.max(
    Math.abs(minX - center.x),
    Math.abs(maxX - center.x),
    1,
  );
  const halfHeight = Math.max(
    Math.abs(minY - center.y),
    Math.abs(maxY - center.y),
    1,
  );

  const availableWidth = Math.max(width - insetLeft - insetRight, 240);
  // Previews have no floating controls and little room, so they keep less margin.
  const padX = compact ? COMPACT_PAD_X : PAD_X;
  const padY = compact ? COMPACT_PAD_Y : PAD_Y;
  const bottomReserve = compact ? 0 : CONTROLS_RESERVE;
  const baseZoom = clamp(
    Math.min(
      (availableWidth / 2 - padX) / halfWidth,
      (height / 2 - bottomReserve - padY) / halfHeight,
    ),
    MIN_FIT_ZOOM,
    1.7,
  );
  const zoom = clamp(baseZoom * user.zoom, MIN_ZOOM, MAX_ZOOM);
  const originX = insetLeft + availableWidth / 2;
  // Leaves room for the floating controls along the bottom edge.
  const originY = height / 2 - bottomReserve;
  const cameraX = center.x + user.dx;
  const cameraY = center.y + user.dy;

  // Studied concepts recede, the one being studied stands out, and the ones
  // still to come keep a medium presence.
  const nodeOpacity = (id: string) => {
    if (id === focusId) return 1;
    const far = overview || compact ? 0.62 : 0.5;
    const settled = statusById[id] === "COMPLETED" ? DONE_OPACITY : 1;

    if (highlightAreaId !== undefined) {
      return (links.areaById.get(id) === highlightAreaId ? 0.92 : far) * settled;
    }
    return (distances.get(id) === 1 ? 0.92 : far) * settled;
  };

  const emphasisScale = (id: string) =>
    id === focusId
      ? FOCUS_SCALE
      : statusById[id] === "IN_PROGRESS"
        ? CURRENT_SCALE
        : statusById[id] === "COMPLETED"
          ? DONE_SCALE
          : 1;

  const zoomBy = (factor: number) =>
    update((current) => ({
      zoom: clamp(current.zoom * factor, MIN_USER_ZOOM, MAX_USER_ZOOM),
    }));
  const fit = () => {
    layout.refit();
    update(() => ({ anchor: "fit", dx: 0, dy: 0, zoom: 1 }));
  };
  const recenter = () => {
    layout.refit();
    update(() => ({ anchor: "focus", dx: 0, dy: 0, zoom: FOCUS_ZOOM }));
  };
  const canZoomOut = zoom > MIN_ZOOM + 0.001 && user.zoom > MIN_USER_ZOOM + 0.001;
  const canZoomIn = zoom < MAX_ZOOM - 0.001 && user.zoom < MAX_USER_ZOOM - 0.001;

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (compact) return;

    drag.current = { x: event.clientX, y: event.clientY, dx: user.dx, dy: user.dy };
    moved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;

    const deltaX = event.clientX - drag.current.x;
    const deltaY = event.clientY - drag.current.y;

    if (!moved.current && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return;

    moved.current = true;
    setDragging(true);
    const start = drag.current;

    update(() => ({
      dx: start.dx - deltaX / zoom,
      dy: start.dy - deltaY / zoom,
    }));
  };

  const handlePointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const select = (id: string) => {
    if (!moved.current && id !== focusId) {
      onSelect(id);
    }
  };

  const handleKeyDown = (event: KeyboardEvent, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(id);
    }
  };

  const touchesFocus = (source: string, target: string) =>
    source === focusId || target === focusId;

  // Dragging a node moves it and lets its neighbours follow; a press that
  // barely moves stays a plain click and selects the concept.
  const startNodeDrag = (event: PointerEvent<SVGGElement>, id: string) => {
    event.stopPropagation();
    moved.current = false;

    const svg = svgRef.current;
    const origin = world.get(id);

    if (compact || event.button !== 0 || !svg || !origin) return;

    const bounds = svg.getBoundingClientRect();
    const toWorld = (clientX: number, clientY: number): WorldPoint => ({
      x: (clientX - bounds.left - originX) / zoom + cameraX,
      y: (clientY - bounds.top - originY) / zoom + cameraY,
    });
    const startX = event.clientX;
    const startY = event.clientY;
    const grab = toWorld(startX, startY);
    const offset = { x: origin.x - grab.x, y: origin.y - grab.y };
    const pointerId = event.pointerId;
    let started = false;

    const move = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;

      if (!started) {
        if (
          Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <
          DRAG_THRESHOLD
        ) {
          return;
        }

        started = true;
        moved.current = true;
        setDraggingNodeId(id);
        layout.beginDrag(id, origin);
      }

      const point = toWorld(moveEvent.clientX, moveEvent.clientY);

      layout.dragTo(id, { x: point.x + offset.x, y: point.y + offset.y });
    };

    const finish = (endEvent: globalThis.PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;

      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);

      if (started) {
        layout.endDrag(id);
        setDraggingNodeId(undefined);
      }
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const clusters =
    !compact && (overview || highlightAreaId !== undefined)
      ? buildClusters(graph, visibleIds, world)
      : [];

  // Every label is a candidate; the ones that would collide are hidden, so the
  // text stays readable at any zoom and grows back as the user zooms in.
  const labelCandidates: LabelCandidate[] = [];

  graph.nodes.forEach((node) => {
    const point = world.get(node.id);

    if (!point || !visibleIds.has(node.id)) return;

    const degree = links.degree.get(node.id) ?? 0;
    const isFocus = node.id === focusId;
    const isCurrent = statusById[node.id] === "IN_PROGRESS";
    const isHub = links.hubs.has(node.id);
    const forced = isFocus || isCurrent || isHub || hoveredId === node.id;
    const inHighlightedArea =
      highlightAreaId !== undefined &&
      links.areaById.get(node.id) === highlightAreaId;

    labelCandidates.push({
      id: node.id,
      x: (point.x - cameraX) * zoom + originX,
      y: (point.y - cameraY) * zoom + originY,
      offset: (getNodeRadius(degree, isHub) + 5) * emphasisScale(node.id) * zoom,
      text: shortLabel(node.label, forced),
      forced,
      priority:
        (distances.get(node.id) === 1 ? 5000 : 0) +
        (statusById[node.id] === "IN_PROGRESS" ? 3000 : 0) +
        (inHighlightedArea ? 1000 : 0) +
        degree,
    });
  });

  const clusterTitleBoxes: LabelBox[] = clusters.map((cluster) => {
    const width = cluster.title.length * 9 + 12;
    const baseline = (cluster.y - cameraY) * zoom + originY - cluster.radius * zoom - 8;
    const x = (cluster.x - cameraX) * zoom + originX;

    return {
      left: x - width / 2,
      right: x + width / 2,
      top: baseline - 14,
      bottom: baseline + 3,
    };
  });

  const shownLabels = pickLabels(labelCandidates, clusterTitleBoxes);

  return (
    <div ref={ref} className="graph-canvas">
      <svg
        ref={svgRef}
        className={`graph-canvas__svg${dragging || draggingNodeId ? " graph-canvas__svg--dragging" : ""}${layout.moving ? " graph-canvas__svg--moving" : ""}${compact ? " graph-canvas__svg--static" : ""}`}
        width={width}
        height={height}
        role="group"
        aria-label="Grafo de conhecimento"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          <radialGradient id={glowId}>
            <stop offset="0" stopColor="#0A84FF" stopOpacity="0.24" />
            <stop offset="1" stopColor="#0A84FF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={currentGlowId}>
            <stop offset="0.35" stopColor={stateColors.progress} stopOpacity="0.38" />
            <stop offset="1" stopColor={stateColors.progress} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={sheenId} cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.38" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g
          className="graph-canvas__scene"
          style={{
            transform: `translate(${originX}px, ${originY}px) scale(${zoom}) translate(${-cameraX}px, ${-cameraY}px)`,
          }}
        >
          {clusters.length > 0 && (
            <g aria-hidden="true">
              {clusters.map((cluster) => {
                const hue = getAreaHue(cluster.areaId);
                const emphasis =
                  highlightAreaId === undefined ||
                  highlightAreaId === cluster.areaId;

                return (
                  <g
                    key={cluster.areaId}
                    className="graph-canvas__cluster"
                    style={{ opacity: emphasis ? 1 : 0.45 }}
                  >
                    <circle
                      cx={cluster.x}
                      cy={cluster.y}
                      r={cluster.radius}
                      fill={hue}
                      stroke={hue}
                    />
                    <text
                      className="graph-canvas__cluster-label"
                      x={cluster.x}
                      y={cluster.y - cluster.radius - 8 / zoom}
                      textAnchor="middle"
                      fill={hue}
                      style={{
                        fontSize: 12 / zoom,
                        strokeWidth: 3 / zoom,
                      }}
                    >
                      {cluster.title}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {focusPoint && focusId && visibleIds.has(focusId) && (
            <circle
              className="graph-canvas__glow"
              cx={focusPoint.x}
              cy={focusPoint.y}
              r={84}
              fill={`url(#${glowId})`}
            />
          )}

          <g>
            {graph.edges.map((edge) => {
              const from = world.get(edge.source);
              const to = world.get(edge.target);

              if (!from || !to) return null;

              const visible =
                visibleIds.has(edge.source) && visibleIds.has(edge.target);
              const crossArea =
                links.areaById.get(edge.source) !==
                links.areaById.get(edge.target);
              const related = edge.type === "related";
              const hovered =
                hoveredId !== undefined &&
                (edge.source === hoveredId || edge.target === hoveredId);
              const faded =
                highlightAreaId === undefined &&
                (distances.get(edge.source) ?? 9) > 1 &&
                (distances.get(edge.target) ?? 9) > 1;
              const strength = touchesFocus(edge.source, edge.target)
                ? 0.5
                : hovered
                  ? 0.35
                  : faded
                    ? overview
                      ? 0.2
                      : 0.08
                    : overview
                      ? 0.2
                      : 0.12;

              return (
                <line
                  key={`${edge.source}>${edge.target}`}
                  className={`graph-canvas__edge${related ? " graph-canvas__edge--related" : ""}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  // A prerequisite is solid (dashed between areas); a see-also
                  // link is dotted and tinted, so the two never look alike.
                  strokeDasharray={
                    related ? "0.5 5" : crossArea ? "4 6" : undefined
                  }
                  style={{ opacity: visible ? strength : 0 }}
                />
              );
            })}
          </g>

          <g>
            {graph.nodes.map((node) => {
              const point = world.get(node.id);

              if (!point) return null;

              const visible = visibleIds.has(node.id);
              const isFocus = node.id === focusId;
              const hue = getAreaHue(node.area?.id);
              const status = statusById[node.id];
              const isHub = links.hubs.has(node.id);
              const isCurrent = status === "IN_PROGRESS";
              const baseRadius = getNodeRadius(links.degree.get(node.id) ?? 0, isHub);
              const scale = emphasisScale(node.id);
              const ringRadius = baseRadius + 5;
              const dimmed = nodeOpacity(node.id) < 0.6;
              const hovered = hoveredId === node.id;
              const bridge = links.bridges.has(node.id);
              const statusLabel = status ? conceptStatusMeta[status].label : "";

              return (
                <g
                  key={node.id}
                  className="graph-canvas__node"
                  style={{
                    opacity: visible ? nodeOpacity(node.id) : 0,
                    pointerEvents: visible ? "auto" : "none",
                    transform: `translate(${point.x}px, ${point.y}px)`,
                  }}
                  role="link"
                  tabIndex={visible ? 0 : -1}
                  aria-hidden={!visible}
                  aria-current={isFocus ? "true" : undefined}
                  aria-label={`${node.label}${node.area ? `, ${node.area.title}` : ""}${statusLabel ? `, ${statusLabel}` : ""}`}
                  onPointerDown={(event) => startNodeDrag(event, node.id)}
                  onClick={() => select(node.id)}
                  onKeyDown={(event) => handleKeyDown(event, node.id)}
                  onPointerEnter={() => setHoveredId(node.id)}
                  onPointerLeave={() => setHoveredId(undefined)}
                >
                  {isFocus && (
                    <circle
                      className="graph-canvas__halo"
                      r={ringRadius * FOCUS_SCALE + 11}
                    />
                  )}

                  {isCurrent && visible && (
                    <circle
                      className="graph-canvas__current-glow"
                      r={ringRadius * scale * 2.1}
                      fill={`url(#${currentGlowId})`}
                    />
                  )}

                  <circle r={ringRadius * scale + 12} fill="transparent" />

                  <g
                    className="graph-canvas__body"
                    style={{ transform: `scale(${scale})` }}
                  >
                    <circle r={baseRadius} fill={hue} />
                    <circle
                      className="graph-canvas__sheen"
                      r={baseRadius}
                      fill={`url(#${sheenId})`}
                    />

                    {status === "COMPLETED" && (
                      <>
                        <circle
                          className="graph-canvas__ring"
                          r={ringRadius}
                          stroke={stateColors.learned}
                        />
                        <g
                          transform={`translate(${ringRadius * Math.SQRT1_2} ${-ringRadius * Math.SQRT1_2})`}
                        >
                          <circle r="5" fill={stateColors.learned} />
                          <path
                            d="M-2.2 0.2 L-0.5 1.9 L2.4 -1.7"
                            className="graph-canvas__check"
                          />
                        </g>
                      </>
                    )}

                    {status === "IN_PROGRESS" && (
                      <>
                        <circle
                          className="graph-canvas__ring graph-canvas__ring--track"
                          r={ringRadius}
                        />
                        <circle
                          className="graph-canvas__ring"
                          r={ringRadius}
                          stroke={stateColors.progress}
                          strokeWidth="2.75"
                        />
                      </>
                    )}

                    {status === "REVIEW_NEEDED" && (
                      <>
                        <circle
                          className="graph-canvas__ring"
                          r={ringRadius}
                          stroke={stateColors.review}
                          strokeWidth="2.25"
                        />
                        <circle
                          r="3"
                          fill={stateColors.review}
                          transform={`translate(${ringRadius * Math.SQRT1_2} ${-ringRadius * Math.SQRT1_2})`}
                        />
                      </>
                    )}

                    {status === "NOT_STARTED" && (
                      <>
                        <circle
                          className="graph-canvas__ring"
                          r={ringRadius}
                          stroke={stateColors.fresh}
                          strokeDasharray="2.5 3.5"
                        />
                        <circle r="2.2" fill="rgba(255,255,255,0.9)" />
                      </>
                    )}

                    {isHub && (
                      <circle
                        className="graph-canvas__hub-ring"
                        r={ringRadius + 4.5}
                        stroke={hue}
                      />
                    )}

                    {bridge && (
                      <g
                        transform={`translate(${ringRadius * Math.SQRT1_2} ${ringRadius * Math.SQRT1_2})`}
                      >
                        <circle
                          className="graph-canvas__link-glyph"
                          cx="-2"
                          r="3.4"
                          stroke={stateColors.connected}
                        />
                        <circle
                          className="graph-canvas__link-glyph"
                          cx="2"
                          r="3.4"
                          stroke={stateColors.connected}
                        />
                      </g>
                    )}
                  </g>

                  <text
                    className={`graph-canvas__label${isFocus || isCurrent ? " graph-canvas__label--focus" : ""}${isHub && !isFocus && !isCurrent ? " graph-canvas__label--hub" : ""}${status === "COMPLETED" && !isFocus ? " graph-canvas__label--done" : ""}${dimmed ? " graph-canvas__label--far" : ""}${hovered ? " graph-canvas__label--hover" : ""}`}
                    y={ringRadius * scale + (isFocus || isCurrent ? 24 : 20) / zoom}
                    textAnchor="middle"
                    aria-hidden="true"
                    style={{
                      fontSize:
                        (isFocus || isCurrent ? 15 : isHub ? 14 : dimmed ? 12 : 13) / zoom,
                      strokeWidth: 4 / zoom,
                      opacity: shownLabels.has(node.id) ? 1 : 0,
                    }}
                  >
                    {shortLabel(node.label, isFocus || isCurrent || hovered)}
                  </text>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {!compact && caption && (
        <p className="graph-canvas__caption">{caption}</p>
      )}

      {!compact && (
        <div
          className="graph-canvas__controls"
          role="group"
          aria-label="Controles de visualização"
        >
          <Button
            variant="neutral"
            size="icon"
            subtle
            aria-label="Diminuir zoom"
            title="Diminuir zoom"
            disabled={!canZoomOut}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            <Minus size={18} strokeWidth={1.6} aria-hidden="true" />
          </Button>

          <Button
            variant="neutral"
            size="icon"
            subtle
            aria-label="Ajustar à tela"
            title="Ajustar tudo à tela"
            aria-pressed={user.anchor === "fit" && user.zoom === 1}
            onClick={fit}
          >
            <Maximize size={18} strokeWidth={1.6} aria-hidden="true" />
          </Button>

          <Button
            variant="neutral"
            size="icon"
            subtle
            aria-label="Aumentar zoom"
            title="Aumentar zoom"
            disabled={!canZoomIn}
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            <Plus size={18} strokeWidth={1.6} aria-hidden="true" />
          </Button>

          <span className="graph-canvas__divider" aria-hidden="true" />

          <Button
            variant="neutral"
            size="icon"
            subtle
            aria-label="Recentralizar no foco"
            title="Focar no conceito selecionado"
            aria-pressed={user.anchor === "focus" && user.dx === 0 && user.dy === 0}
            disabled={!focusPoint}
            onClick={recenter}
          >
            <Locate size={18} strokeWidth={1.6} aria-hidden="true" />
          </Button>

          <Button
            variant="neutral"
            size="icon"
            subtle
            aria-label="Restaurar disposição"
            title="Restaurar nós movidos"
            disabled={layout.pinned.size === 0}
            onClick={layout.reset}
          >
            <RotateCcw size={18} strokeWidth={1.6} aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
