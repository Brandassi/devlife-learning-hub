import { paths } from "../../../routes";
import { GATEWAY_PLAYBOOK_CHAPTER } from "../../../services/architecturePlaybookService";
import type { IncidentLevel, IncidentScenario } from "../../../services/incidentLabService";

export const SEVERITY_META: Record<IncidentScenario["severity"], { badgeClass: string }> = {
  "P1 - CRÍTICO": {
    badgeClass: "incident-severity--critical",
  },
  "P2 - ALTO": {
    badgeClass: "incident-severity--high",
  },
  "P3 - MÉDIO": {
    badgeClass: "incident-severity--medium",
  },
};

export function formatIncidentLevel(level: IncidentLevel): string {
  return level === "BÁSICO" ? "Básico · Iniciante" : "Avançado";
}

export function resolvePlaybookChapterHref(moduleId: string): string {
  if (!moduleId || moduleId === GATEWAY_PLAYBOOK_CHAPTER.id) {
    return `${paths.playbook}#${GATEWAY_PLAYBOOK_CHAPTER.id}`;
  }
  const encoded = encodeURIComponent(moduleId);
  return `${paths.playbook}?modulo=${encoded}#playbook-chapter-${encoded}`;
}
