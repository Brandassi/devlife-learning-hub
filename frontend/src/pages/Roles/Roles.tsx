import { Check, Minus, ShieldCheck, UserCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import PlatformHeader from "../../components/platform/PlatformHeader";
import { permissionLabels, roleLabels } from "../../components/platform/permissionLabels";
import Card from "../../components/ui/Card";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getRoleMatrix } from "../../platform/auth/platformService";
import { USER_ROLES } from "../../platform/identity/identity";
import type { UserRole } from "../../platform/identity/identity";

interface RoleProfileCard {
  role: UserRole;
  title: string;
  badge: string;
  summary: string;
  icon: LucideIcon;
}

const ROLE_PROFILES: readonly RoleProfileCard[] = [
  {
    role: "ADMIN",
    title: roleLabels.ADMIN,
    badge: "Governança total",
    summary:
      "Responsável pela administração global da Devlife, com acesso completo à gestão de equipes, políticas de acesso, sincronização e saúde da plataforma.",
    icon: ShieldCheck,
  },
  {
    role: "MANAGER",
    title: roleLabels.MANAGER,
    badge: "Acompanhamento",
    summary: "Acompanha o progresso dos colaboradores e compartilha direcionamentos.",
    icon: UserCheck,
  },
  {
    role: "MODERATOR",
    title: roleLabels.MODERATOR,
    badge: "Aprendizagem",
    summary:
      "Pessoa que utiliza os recursos de aprendizagem sem acesso à gestão de contas.",
    icon: UserCheck,
  },
  {
    role: "STUDENT",
    title: roleLabels.STUDENT,
    badge: "Aprendizagem corporativa",
    summary:
      "Membro da equipe dedicado à capacitação contínua, com acesso direto às trilhas de conhecimento, aulas práticas e acompanhamento da própria evolução.",
    icon: Users,
  },
];

// What each role may do, as the server decides it. Read-only: there is one role
// per user and the roles are fixed, so there is nothing to edit here; the
// page exists so nobody has to guess what an administrator, moderator or collaborator can do.
export default function Roles() {
  const { data, error } = useServerQuery(getRoleMatrix);

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Papéis"
        subtitle="Perfis de acesso e responsabilidades na Devlife. Cada pessoa possui um único papel alinhado à sua atuação."
      />

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      <div className="roles-cards" aria-label="Perfis de acesso">
        {ROLE_PROFILES.map((profile) => {
          const Icon = profile.icon;

          return (
            <Card key={profile.role} className="role-card">
              <div className="role-card__header">
                <span className="role-card__icon" aria-hidden="true">
                  <Icon size={20} strokeWidth={1.8} />
                </span>
                <div className="role-card__heading">
                  <h2 className="role-card__title">{profile.title}</h2>
                  <span className="chip" data-role={profile.role}>
                    {profile.badge}
                  </span>
                </div>
              </div>

              <p className="role-card__summary">{profile.summary}</p>

              <ul className="role-card__list" aria-label={`Permissões de ${profile.title}`}>
                {(data?.roles[profile.role] ?? []).map((permission) => (
                  <li key={permission}>
                    <Check size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{permissionLabels[permission]?.title ?? permission}</span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>

      {data && (
        <div className="users-scroll" role="region" aria-label="Matriz de permissões com rolagem horizontal" tabIndex={0}>
          <table className="roles-table">
            <thead>
              <tr>
                <th scope="col">Permissão</th>
                {USER_ROLES.map((role) => <th key={role} scope="col">{roleLabels[role]}</th>)}
              </tr>
            </thead>

            <tbody>
              {data.permissions.map((permission) => {
                const label = permissionLabels[permission];

                return (
                  <tr key={permission}>
                    <th scope="row">
                      <span className="roles-table__title">{label?.title ?? permission}</span>
                      <span className="roles-table__detail">{label?.detail}</span>
                    </th>

                    {USER_ROLES.map((role) => {
                      const allowed = data.roles[role]?.includes(permission) ?? false;

                      return (
                        <td key={role} data-allowed={allowed ? "true" : "false"}>
                          {allowed ? (
                            <Check size={16} strokeWidth={2} aria-label="Permitido" />
                          ) : (
                            <Minus size={16} strokeWidth={1.6} aria-label="Não permitido" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
