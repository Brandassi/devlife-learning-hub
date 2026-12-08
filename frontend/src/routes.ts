import type { ConceptSection, SearchTarget } from "./types/Search";

// The id of each block of the concept page a search result can open.
export const conceptSectionIds: Record<ConceptSection, string> = {
  "study-guide": "guia-de-estudo",
  notes: "notas",
  resources: "recursos",
};

export const routePatterns = {
  home: "/",
  courses: "/courses",
  journey: "/journey",
  knowledge: "/knowledge",
  knowledgeAreaIndex: "/knowledge-area",
  knowledgeArea: "/knowledge-area/:id",
  conceptIndex: "/concept",
  concept: "/concept/:id",
  // Legacy path kept only for redirecting old bookmarks to the Journey.
  graph: "/graph",
  analytics: "/analytics",
  playbook: "/playbook",
  incidents: "/incidents",
  apiGovernance: "/api-governance",
  glossary: "/glossary",
  studyNotes: "/study-notes",
  drillCards: "/drill-cards",
  manager: "/manager",
  timeline: "/timeline",
  session: "/session",
  login: "/login",
  // The Platform Control Center (administrators only).
  platform: "/platform",
  platformAnalytics: "/platform/analytics",
  users: "/users",
  roles: "/roles",
  devices: "/devices",
  sync: "/sync",
  recovery: "/recovery",
  // Where Backup used to be; it redirects to the Recovery page.
  legacyBackup: "/backup",
} as const;

export const paths = {
  home: routePatterns.home,
  courses: routePatterns.courses,
  journey: routePatterns.journey,
  knowledge: routePatterns.knowledge,
  analytics: routePatterns.analytics,
  playbook: routePatterns.playbook,
  incidents: routePatterns.incidents,
  apiGovernance: routePatterns.apiGovernance,
  glossary: routePatterns.glossary,
  studyNotes: routePatterns.studyNotes,
  drillCards: routePatterns.drillCards,
  manager: routePatterns.manager,
  timeline: routePatterns.timeline,
  session: routePatterns.session,
  login: routePatterns.login,
  platform: routePatterns.platform,
  platformAnalytics: routePatterns.platformAnalytics,
  users: routePatterns.users,
  roles: routePatterns.roles,
  devices: routePatterns.devices,
  sync: routePatterns.sync,
  recovery: routePatterns.recovery,
  conceptIndex: routePatterns.conceptIndex,
  knowledgeArea: (id: string) => `/knowledge-area/${encodeURIComponent(id)}`,
  concept: (id: string, section?: ConceptSection) =>
    `/concept/${encodeURIComponent(id)}${section ? `#${conceptSectionIds[section]}` : ""}`,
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
