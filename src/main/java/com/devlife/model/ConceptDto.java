package com.devlife.model;
import java.util.List;
public class ConceptDto {

    private String id;
    private String title;
    private String description;
    private String status;
    private String areaId;
    private String origin;
    // What must be learned first (dependsOn) and what is only related
    // (relatedConcepts): two lists, because they mean different things.
    private List<String> prerequisiteIds;
    private List<String> relatedIds;
}
