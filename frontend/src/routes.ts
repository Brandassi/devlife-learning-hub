import type { ConceptSection, SearchTarget } from "./types/Search";

// The id of each block of the concept page a search result can open.
export const conceptSectionIds: Record<ConceptSection, string> = {
  "study-guide": "guia-de-estudo",
  notes: "notas",
  resources: "recursos",
};

export const routePatterns = {
  home: "/",
  journey: "/journey",
  knowledge: "/knowledge",
  knowledgeAreaIndex: "/knowledge-area",
  knowledgeArea: "/knowledge-area/:id",
  conceptIndex: "/concept",
  concept: "/concept/:id",
  graph: "/graph",
  review: "/review",
  analytics: "/analytics",
  timeline: "/timeline",
  session: "/session",
  login: "/login",
  // The Platform Control Center (administrators only).
  platform: "/platform",
  platformAnalytics: "/platform/analytics",
  users: "/users",
  roles: "/roles",
  devices: "/devices",
  ownership: "/ownership",
  sync: "/sync",
  recovery: "/recovery",
  // Where Backup used to be; it redirects to the Recovery page.
  legacyBackup: "/backup",
} as const;

export const paths = {
  home: routePatterns.home,
  journey: routePatterns.journey,
  knowledge: routePatterns.knowledge,
  analytics: routePatterns.analytics,
  timeline: routePatterns.timeline,
  session: routePatterns.session,
  login: routePatterns.login,
  platform: routePatterns.platform,
  platformAnalytics: routePatterns.platformAnalytics,
  users: routePatterns.users,
  roles: routePatterns.roles,
  devices: routePatterns.devices,
  ownership: routePatterns.ownership,
  sync: routePatterns.sync,
  recovery: routePatterns.recovery,
  conceptIndex: routePatterns.conceptIndex,
  knowledgeArea: (id: string) => `/knowledge-area/${encodeURIComponent(id)}`,
  concept: (id: string, section?: ConceptSection) =>
    `/concept/${encodeURIComponent(id)}${section ? `#${conceptSectionIds[section]}` : ""}`,
  graph: (conceptId?: string) =>
    conceptId
      ? `${routePatterns.graph}?concept=${encodeURIComponent(conceptId)}`
      : routePatterns.graph,
  review: (conceptId?: string) =>
    conceptId
      ? `${routePatterns.review}?concept=${encodeURIComponent(conceptId)}`
      : routePatterns.review,
};

// Where a result leads: a page of the app, or the address of an external link.
export function getSearchTargetPath(target: SearchTarget): string {
  switch (target.kind) {
    case "area":
      return paths.knowledgeArea(target.areaId);
    case "concept":
      return paths.concept(target.conceptId, target.section);
    case "external":
      return target.url;
  }
}
