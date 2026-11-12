interface GraphNode {
  id: string;
  label: string;
  area?: { id: string; title: string };
}

export type GraphEdgeType = "prerequisite" | "related";

// A relation between two concepts. A "prerequisite" has an order: the source
// is learned before the target. A "related" one is a see-also link with none.
export interface GraphEdge {
  source: string;
  target: string;
  type: GraphEdgeType;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  activeNodeId?: string;
}

export type GraphStructure = Pick<GraphData, "nodes" | "edges">;
