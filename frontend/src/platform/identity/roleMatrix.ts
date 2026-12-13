import { routePatterns } from "../../routes";
import type { UserRole } from "./identity";
import { canAccessRoute } from "./permissions";

// The access of each role, by area of the app. Every cell is answered by the same function the route guard uses
// (canAccessRoute), so the Roles page cannot say something the app does not do. The Firestore rules enforce the same
// split on the data: only administrators manage accounts; administrators and managers read the team's progress.

export const MATRIX_ROLES: readonly UserRole[] = ["STUDENT", "MODERATOR", "MANAGER", "ADMIN"];

export interface AccessArea {
  id: string;
  title: string;
  detail: string;
  // A path inside the area, used to ask canAccessRoute.
  path: string;
}

export const ACCESS_AREAS: readonly AccessArea[] = [
  { id: "learning", title: "Aulas, jornada e conhecimento", detail: "Cursos, jornada, conceitos, análises e linha do tempo pessoais.", path: routePatterns.journey },
  { id: "practice", title: "Prática", detail: "Playbook, simulador de incidentes, auditoria de APIs, fichas de treino e notas de estudo.", path: routePatterns.playbook },
  { id: "glossary", title: "Glossário", detail: "Consulta aos termos técnicos.", path: routePatterns.glossary },
  { id: "account", title: "Minha conta → Segurança", detail: "Cada pessoa troca a própria senha.", path: routePatterns.accountSecurity },
  { id: "leadership", title: "Visão de Gestão e 1:1", detail: "Métricas da equipe, progresso dos colaboradores, relatório executivo e direcionamentos.", path: routePatterns.manager },
  { id: "platform", title: "Plataforma e métricas globais", detail: "Painel da plataforma e análises de todos os usuários.", path: routePatterns.platform },
  { id: "users", title: "Usuários", detail: "Editar, desativar e reativar contas e ajustar papéis. As pessoas se cadastram sozinhas.", path: routePatterns.users },
  { id: "roles", title: "Papéis", detail: "Esta matriz de papéis e acessos.", path: routePatterns.roles },
];

export function accessMatrix(): { area: AccessArea; allowed: Record<UserRole, boolean> }[] {
  return ACCESS_AREAS.map((area) => ({
    area,
    allowed: Object.fromEntries(MATRIX_ROLES.map((role) => [role, canAccessRoute({ role }, area.path)])) as Record<UserRole, boolean>,
  }));
}
