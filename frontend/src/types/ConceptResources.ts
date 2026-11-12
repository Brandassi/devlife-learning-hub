// External study material of one concept (see generated/conceptResources.json).

// Official material: the documentation each concept points to.
export type ReferenceType = "oracle" | "dev-java" | "javadoc";

export interface StudyReference {
  type: ReferenceType;
  title: string;
  url: string;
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
}

export interface ConceptResources {
  references: StudyReference[];
  resources: StudyResource[];
}
