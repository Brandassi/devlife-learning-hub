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
  // Minha conta → Segurança: every signed-in person.
  accountSecurity: "/account/security",
  // The Platform Control Center (administrators only).
  platform: "/platform",
  platformAnalytics: "/platform/analytics",
  users: "/users",
  roles: "/roles",
  // Pages that no longer exist (the data lives in Firebase): old bookmarks go to the Platform.
  removedDevices: "/devices",
  removedSync: "/sync",
  removedRecovery: "/recovery",
  removedBackup: "/backup",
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
  accountSecurity: routePatterns.accountSecurity,
  // The public screen of "Esqueci minha senha"; the old /recovery address leads here.
  forgotPassword: `${routePatterns.login}?view=forgot`,
  platform: routePatterns.platform,
  platformAnalytics: routePatterns.platformAnalytics,
  users: routePatterns.users,
  roles: routePatterns.roles,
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
