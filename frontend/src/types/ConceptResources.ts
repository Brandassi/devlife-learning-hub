// External study material of one concept (see generated/conceptResources.json).

// Official material: the documentation each concept points to.
export type ReferenceType = "oracle" | "dev-java" | "javadoc" | "junit";
export type ContentLanguage = "en" | "pt";

export interface StudyReference {
  type: ReferenceType;
  title: string;
  url: string;
  language: ContentLanguage;
}

// Practice and deeper learning: a project idea or a challenge on a platform.
export type ResourceType =
  | "project"
  | "hackerrank"
  | "beecrowd"
  | "exercism"
  | "leetcode";

export interface StudyResource {
  type: ResourceType;
  title: string;
  description: string;
  // A project suggestion has no page to open.
  url: string | null;
  language?: ContentLanguage;
}

export interface ConceptResources {
  references: StudyReference[];
  resources: StudyResource[];
}
