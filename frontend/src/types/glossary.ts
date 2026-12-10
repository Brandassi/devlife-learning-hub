export interface GlossaryTerm {
  id: string;
  term: string;
  category: string;
  simpleDefinition: string;
  everydayAnalogy: string;
  technicalContext: string;
  codeSnippet?: string;
  // Search keywords of the built-in catalog; authored terms do not need them.
  tags?: string[];
  isCustom?: boolean;
  createdAt?: string;
}

export type CreateGlossaryTermInput = Omit<GlossaryTerm, "id" | "isCustom" | "createdAt" | "tags">;
