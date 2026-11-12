package com.devlife.model;

public class CourseDto {

    private String id;
    private String title;
    private double progress;

    private String currentConceptId;
    private String nextConceptId;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public double getProgress() {
        return progress;
    }

    public void setProgress(double progress) {
        this.progress = progress;
    }

    public String getCurrentConceptId() {
        return currentConceptId;
    }

    public void setCurrentConceptId(String currentConceptId) {
        this.currentConceptId = currentConceptId;
    }

    public String getNextConceptId() {
        return nextConceptId;
    }

    public void setNextConceptId(String nextConceptId) {
        this.nextConceptId = nextConceptId;
    }
}