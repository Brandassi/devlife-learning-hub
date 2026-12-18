import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { routePatterns } from "../routes";

const routeTitles: Record<string, string> = {
  [routePatterns.home]: "Início",
  [routePatterns.courses]: "Trilhas de Capacitação",
  [routePatterns.journey]: "Jornada",
  [routePatterns.knowledge]: "Conhecimento",
  [routePatterns.conceptIndex]: "Conceitos",
  [routePatterns.analytics]: "Análises",
  [routePatterns.playbook]: "Playbook Técnico",
  [routePatterns.incidents]: "Simulador de Incidentes",
  [routePatterns.apiGovernance]: "Governança de APIs",
  [routePatterns.glossary]: "Glossário",
  [routePatterns.studyNotes]: "Diário de Bordo",
  [routePatterns.drillCards]: "Fichas de Treino Java",
  [routePatterns.manager]: "Visão de Gestão",
  [routePatterns.timeline]: "Linha do Tempo",
  [routePatterns.session]: "Sessão de Estudo",
  [routePatterns.platform]: "Plataforma",
  [routePatterns.platformAnalytics]: "Análises da Plataforma",
  [routePatterns.users]: "Usuários",
  [routePatterns.roles]: "Papéis e Permissões",
  [routePatterns.login]: "Entrar",
};

export function pageTitleForPath(pathname: string): string {
  let title = routeTitles[pathname];

  if (!title && pathname.startsWith("/knowledge-area/")) {
    title = "Área de Conhecimento";
  } else if (!title && pathname.startsWith("/concept/")) {
    title = "Conceito";
  }

  return `${title ?? "Página não encontrada"} · DevLife`;
}

export function updatePageTitle(
  pathname: string,
  target: Pick<Document, "title"> = document,
): void {
  target.title = pageTitleForPath(pathname);
}

export default function usePageTitle(): void {
  const { pathname } = useLocation();

  useEffect(() => {
    updatePageTitle(pathname);
  }, [pathname]);
}
