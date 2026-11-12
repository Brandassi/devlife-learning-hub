package com.devlife.model;

public class GraphEdgeDto {
    private String source;
    private String target;
    // "prerequisite" (source must be learned before target) or "related" (a
    // see-also link with no order). The two are never mixed in one edge model.
    private String type;
}
