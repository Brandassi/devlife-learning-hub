import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import GraphCanvas from "../../components/graph/GraphCanvas";
import GraphFocusPanel from "../../components/graph/GraphFocusPanel";
import Button from "../../components/ui/Button";
import {
  getDegrees,
  getNeighborhood,
} from "../../components/graph/graphLayout";
import { getAreaHue, stateColors } from "../../components/graph/graphTheme";
import { useAsyncData } from "../../hooks/useAsyncData";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getConcepts, getGraph } from "../../services/knowledgeService";
import type { ConceptStatus } from "../../types/Concept";

type GraphMode = "whole" | "area" | "around";

const modes: { id: GraphMode; label: string }[] = [
  { id: "whole", label: "Rede completa" },
  { id: "area", label: "Por área" },
  { id: "around", label: "Em torno de um conceito" },
];

const stepOptions = [1, 2, 3];

// Floating panels sit over the canvas only when the page is wide enough. The
// insets keep the network clear of them (panel width + margin + breathing room).
const FLOATING_QUERY = "(min-width: 1200px)";
const LEFT_COMPACT_INSET = 72;
const LEFT_OPEN_INSET = 232;
const RIGHT_INSET = 256;

function subscribeToFloating(onChange: () => void) {
  const query = window.matchMedia(FLOATING_QUERY);

  query.addEventListener("change", onChange);

  return () => query.removeEventListener("change", onChange);
}

function useFloatingPanels() {
  return useSyncExternalStore(
    subscribeToFloating,
    () => window.matchMedia(FLOATING_QUERY).matches,
    () => false,
  );
}

function Ring({ kind }: { kind: "learned" | "progress" | "fresh" | "review" }) {
  return (
    <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
      {kind === "learned" && (
        <circle
          r="5.5"
          fill="none"
          stroke={stateColors.learned}
          strokeWidth="1.75"
        />
      )}
      {kind === "progress" && (
        <>
          <circle
            r="5.5"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.75"
          />
          <path
            d="M0 -5.5 A5.5 5.5 0 0 1 0 5.5"
            fill="none"
            stroke={stateColors.progress}
            strokeWidth="2.25"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "review" && (
        <>
          <circle
            r="5.5"
            fill="none"
            stroke={stateColors.review}
            strokeWidth="2.25"
          />
          <circle cx="4" cy="-4" r="2.2" fill={stateColors.review} />
        </>
      )}
      {kind === "fresh" && (
        <>
          <circle
            r="5.5"
            fill="none"
            stroke={stateColors.fresh}
            strokeWidth="1.75"
            strokeDasharray="2 2.5"
          />
          <circle r="1.6" fill="rgba(255,255,255,0.9)" />
        </>
      )}
    </svg>
  );
}

export default function Graph() {
  const navigate = useNavigate();
  const floating = useFloatingPanels();
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get("concept") ?? undefined;
  const { data: graph } = useAsyncData(getGraph);
  const { data: concepts } = useAsyncData(getConcepts);
  const [mode, setMode] = useState<GraphMode>(requestedId ? "around" : "whole");
  const [areaId, setAreaId] = useState<string | undefined>();
  const [steps, setSteps] = useState(2);
  // The side panel starts compact so the network is what the page shows.
  const [leftOpen, setLeftOpen] = useState(false);

  if (!graph || !concepts) {
    return null;
  }

  const statusById = Object.fromEntries(
    concepts.map((concept) => [concept.id, concept.status]),
  ) as Record<string, ConceptStatus>;

  const highlightId =
    requestedId !== undefined &&
    graph.nodes.some((node) => node.id === requestedId)
      ? requestedId
      : undefined;
  const requestedFocusId = highlightId ?? graph.activeNodeId;
  const focusNode = graph.nodes.find((node) => node.id === requestedFocusId);

  const areas = graph.nodes.reduce((counts, node) => {
    if (node.area) {
      const entry = counts.get(node.area.id);

      counts.set(node.area.id, {
        title: node.area.title,
        count: (entry?.count ?? 0) + 1,
      });
    }

    return counts;
  }, new Map<string, { title: string; count: number }>());

  const selectedAreaId =
    areaId !== undefined && areas.has(areaId) ? areaId : [...areas.keys()][0];
  const selectedArea = areas.get(selectedAreaId);

  const areaOf = new Map(graph.nodes.map((node) => [node.id, node.area?.id]));
  const neighborhood =
    mode === "around" && requestedFocusId !== undefined
      ? getNeighborhood(graph, requestedFocusId, steps)
      : undefined;
  const areaEdges =
    mode === "area"
      ? graph.edges.filter(
          (edge) =>
            areaOf.get(edge.source) === selectedAreaId ||
            areaOf.get(edge.target) === selectedAreaId,
        )
      : undefined;

  const visibleIds = new Set(
    neighborhood?.nodes.map((node) => node.id) ??
      areaEdges?.flatMap((edge) => [edge.source, edge.target]) ??
      graph.nodes.map((node) => node.id),
  );
  const visibleEdges = neighborhood?.edges ?? areaEdges ?? graph.edges;
  const focusId =
    requestedFocusId !== undefined && visibleIds.has(requestedFocusId)
      ? requestedFocusId
      : undefined;
  const visibleCount = visibleIds.size;
  const compactLeft = floating && !leftOpen;

  const scope =
    mode === "around" && focusNode
      ? `Em torno de ${focusNode.label}, a ${countOf(steps, "passo", "passos")} de distância`
      : mode === "area" && selectedArea
        ? selectedArea.title
        : "Rede completa";

  const degree = getDegrees(visibleEdges);

  const focusAreas = new Set<string>();

  graph.edges.forEach(({ source, target }) => {
    const other =
      source === focusId ? target : target === focusId ? source : undefined;
    const otherArea = other ? areaOf.get(other) : undefined;

    if (otherArea && otherArea !== areaOf.get(focusId ?? "")) {
      focusAreas.add(otherArea);
    }
  });

  const topNode = graph.nodes
    .filter((node) => visibleIds.has(node.id))
    .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))[0];

  const caption =
    focusNode && focusAreas.size > 0
      ? `${focusNode.label} conecta ${focusAreas.size + 1} áreas.`
      : topNode && (degree.get(topNode.id) ?? 0) > 0
        ? `${topNode.label} é o conceito mais conectado nesta visão.`
        : undefined;

  const viewKey = `${mode}:${mode === "area" ? selectedAreaId : ""}:${
    mode === "around" ? `${steps}:${requestedFocusId}` : ""
  }`;

  return (
    <div className="graph-page">
      <div className="graph-page__header">
        <div className="graph-page__heading">
          <h1 className="graph-page__title">Grafo de conhecimento</h1>

          <p className="graph-page__scope">
            {scope} · {visibleCount} conceitos, {visibleEdges.length} relações
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Visão do grafo">
          {modes.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`segmented__option${item.id === mode ? " segmented__option--active" : ""}`}
              aria-pressed={item.id === mode}
              disabled={item.id === "around" && requestedFocusId === undefined}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="graph-stage">
        <div className="graph-stage__canvas">
          <GraphCanvas
            graph={graph}
            visibleIds={visibleIds}
            focusId={focusId}
            highlightAreaId={mode === "area" ? selectedAreaId : undefined}
            statusById={statusById}
            insetLeft={
              floating
                ? compactLeft
                  ? LEFT_COMPACT_INSET
                  : LEFT_OPEN_INSET
                : 0
            }
            insetRight={floating && focusId ? RIGHT_INSET : 0}
            centerOnFocus={mode === "around"}
            overview={mode === "whole"}
            viewKey={viewKey}
            layoutKey="network"
            caption={caption}
            onSelect={(conceptId) => navigate(paths.graph(conceptId))}
          />
        </div>

        <aside
          className={`graph-stage__panel graph-stage__panel--left${compactLeft ? " graph-stage__panel--compact" : ""}`}
        >
          <div className="graph-stage__panel-head">
            {!compactLeft && <span className="eyebrow">Áreas</span>}

            {floating && (
              <Button
                variant="neutral"
                size="icon"
                subtle
                className="graph-stage__toggle"
                aria-expanded={leftOpen}
                aria-label={
                  leftOpen ? "Recolher painel lateral" : "Expandir painel lateral"
                }
                title={leftOpen ? "Recolher" : "Áreas e legenda"}
                onClick={() => setLeftOpen((open) => !open)}
              >
                {leftOpen ? (
                  <PanelLeftClose size={16} aria-hidden="true" />
                ) : (
                  <PanelLeftOpen size={16} aria-hidden="true" />
                )}
              </Button>
            )}
          </div>

          {compactLeft ? (
            <ul className="graph-rail">
              {[...areas].map(([id, area]) => (
                <li key={id}>
                  <button
                    type="button"
                    className={`graph-rail__area${mode === "area" && id === selectedAreaId ? " graph-rail__area--active" : ""}`}
                    aria-label={`${area.title}, ${countOf(area.count, "conceito", "conceitos")}`}
                    title={`${area.title} · ${area.count}`}
                    onClick={() => {
                      setAreaId(id);
                      setMode("area");
                    }}
                  >
                    <span
                      className="status-dot"
                      style={{ background: getAreaHue(id) }}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <ul className="insight-list" style={{ marginTop: "8px" }}>
                {[...areas].map(([id, area]) => (
                  <li key={id}>
                    <button
                      type="button"
                      className={`insight-list__item graph-page__area${mode === "area" && id === selectedAreaId ? " graph-page__area--active" : ""}`}
                      onClick={() => {
                        setAreaId(id);
                        setMode("area");
                      }}
                    >
                      <span className="graph-page__area-name">
                        <span
                          className="status-dot"
                          style={{ background: getAreaHue(id) }}
                          aria-hidden="true"
                        />
                        {area.title}
                      </span>
                      <span className="insight-list__meta">{area.count}</span>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="graph-stage__group">
                <span className="eyebrow">Passos de distância</span>

                <div
                  className="segmented"
                  role="group"
                  aria-label="Passos de distância"
                  style={{ marginTop: "12px" }}
                >
                  {stepOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented__option${option === steps && mode === "around" ? " segmented__option--active" : ""}`}
                      aria-pressed={option === steps}
                      onClick={() => {
                        setSteps(option);
                        setMode("around");
                      }}
                      disabled={requestedFocusId === undefined}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div className="graph-stage__group">
                <span className="eyebrow">Linhas</span>

                <ul className="graph-page__legend">
                  <li className="graph-page__legend-item">
                    <svg width="28" height="8" aria-hidden="true">
                      <line
                        x1="0"
                        y1="4"
                        x2="28"
                        y2="4"
                        stroke="rgba(255,255,255,0.5)"
                        strokeWidth="1.25"
                      />
                    </svg>
                    Pré-requisito
                  </li>
                  <li className="graph-page__legend-item">
                    <svg width="28" height="8" aria-hidden="true">
                      <line
                        x1="0"
                        y1="4"
                        x2="28"
                        y2="4"
                        stroke="rgba(255,255,255,0.5)"
                        strokeWidth="1.25"
                        strokeDasharray="4 5"
                      />
                    </svg>
                    Pré-requisito entre áreas
                  </li>
                  <li className="graph-page__legend-item">
                    <svg width="28" height="8" aria-hidden="true">
                      <line
                        x1="1"
                        y1="4"
                        x2="27"
                        y2="4"
                        stroke="var(--accent-soft)"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeDasharray="0.5 5"
                      />
                    </svg>
                    Relacionado
                  </li>
                </ul>
              </div>

              <div className="graph-stage__group">
                <span className="eyebrow">Estados</span>

                <ul className="graph-page__legend">
                  <li className="graph-page__legend-item">
                    <Ring kind="learned" />
                    Concluído
                  </li>
                  <li className="graph-page__legend-item">
                    <Ring kind="progress" />
                    Em andamento
                  </li>
                  <li className="graph-page__legend-item">
                    <Ring kind="fresh" />
                    Não iniciado
                  </li>
                  <li className="graph-page__legend-item">
                    <Ring kind="review" />
                    Revisão necessária
                  </li>
                </ul>
              </div>
            </>
          )}
        </aside>

        {focusId !== undefined && (
          <aside className="graph-stage__panel graph-stage__panel--right">
            <GraphFocusPanel conceptId={focusId} />
          </aside>
        )}
      </div>
    </div>
  );
}
