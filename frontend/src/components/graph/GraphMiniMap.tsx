import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import { getConcepts, getGraph } from "../../services/knowledgeService";
import type { ConceptStatus } from "../../types/Concept";
import type { GraphData } from "../../types/Graph";
import GraphCanvas from "./GraphCanvas";
import {
  edgeKey,
  pickAreaFocus,
  selectAreaPreview,
  selectFocusedPreview,
} from "./graphPreview";

interface GraphMiniMapProps {
  title: string;
  openLabel: string;
  // Without an area, the preview follows the current concept (1 and 2 hops away).
  areaId?: string;
  height?: number;
}

export default function GraphMiniMap({
  title,
  openLabel,
  areaId,
  height = 300,
}: GraphMiniMapProps) {
  const navigate = useNavigate();
  const { data: graph } = useAsyncData(getGraph);
  const { data: concepts } = useAsyncData(getConcepts);

  // The preview lays out only what it shows, so a handful of concepts fill the
  // small canvas instead of being lost inside the whole network.
  const preview = useMemo(() => {
    if (!graph || !concepts) {
      return null;
    }

    const statusById = Object.fromEntries(
      concepts.map((concept) => [concept.id, concept.status]),
    ) as Record<string, ConceptStatus>;
    const current = graph.activeNodeId;
    const focusId =
      areaId === undefined
        ? current
        : current &&
            graph.nodes.some((node) => node.id === current && node.area?.id === areaId)
          ? current
          : pickAreaFocus(graph, areaId, statusById);

    if (focusId === undefined) {
      return null;
    }

    const selection =
      areaId === undefined
        ? selectFocusedPreview(graph, focusId)
        : selectAreaPreview(graph, areaId, focusId);
    const subgraph: GraphData = {
      nodes: graph.nodes.filter((node) => selection.nodeIds.has(node.id)),
      edges: graph.edges.filter((edge) =>
        selection.edgeKeys.has(edgeKey(edge.source, edge.target)),
      ),
      activeNodeId: focusId,
    };

    return {
      subgraph,
      statusById,
      focusId,
      focusLabel: graph.nodes.find((node) => node.id === focusId)?.label,
      visibleIds: new Set(subgraph.nodes.map((node) => node.id)),
    };
  }, [graph, concepts, areaId]);

  if (!preview || preview.subgraph.nodes.length === 0) {
    return null;
  }

  const { subgraph, statusById, focusId, focusLabel, visibleIds } = preview;

  return (
    <section className="graph-preview" aria-label={title}>
      <div className="graph-preview__header">
        <h3 className="graph-preview__title">{title}</h3>

        <Link to={paths.graph(focusId)} className="graph-preview__open">
          {openLabel}
        </Link>
      </div>

      <div className="graph-preview__canvas" style={{ height }}>
        <GraphCanvas
          graph={subgraph}
          visibleIds={visibleIds}
          focusId={focusId}
          statusById={statusById}
          insetLeft={0}
          insetRight={0}
          centerOnFocus
          compact
          viewKey={`mini:${areaId ?? "all"}:${focusId}`}
          onSelect={(conceptId) => navigate(paths.graph(conceptId))}
        />
      </div>

      <p className="graph-preview__caption">
        {subgraph.nodes.length} conceitos · {subgraph.edges.length} relações
        {focusLabel ? ` · foco em ${focusLabel}` : ""}
      </p>
    </section>
  );
}
