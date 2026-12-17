import { Check, Minus, ShieldCheck, UserCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import PlatformHeader from "../../components/platform/PlatformHeader";
import { permissionLabels, roleLabels } from "../../components/platform/permissionLabels";
import Card from "../../components/ui/Card";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getRoleMatrix } from "../../platform/auth/platformService";
import type { UserRole } from "../../platform/identity/identity";

interface RoleProfileCard {
  role: UserRole;
  title: string;
  badge: string;
  summary: string;
  icon: LucideIcon;
  capabilities: string[];
}

const ROLE_PROFILES: readonly RoleProfileCard[] = [
  {
    role: "ADMIN",
    title: roleLabels.ADMIN,
    badge: "Governança total",
    summary:
      "Responsável pela administração global da Devlife, com acesso completo à gestão de equipes, políticas de acesso, sincronização e saúde da plataforma.",
    icon: ShieldCheck,
    capabilities: [
      "Cadastrar e gerenciar colaboradores, moderadores e administradores",
      "Acompanhar indicadores globais, dispositivos e propriedade de dados",
      "Operar rotinas de sincronização, auditoria, backup e recuperação",
      "Acessar integralmente a jornada de aprendizagem e conteúdos",
    ],
  },
  {
    role: "MODERATOR",
    title: roleLabels.MODERATOR,
    badge: "Gestão de equipe",
    summary:
      "Liderança ou ponto focal de capacitação, focado no cadastro e acompanhamento de colaboradores sem exposição às configurações técnicas de infraestrutura.",
    icon: UserCheck,
    capabilities: [
      "Cadastrar novos colaboradores e manter dados cadastrais atualizados",
      "Ativar ou desativar o acesso de colaboradores da operação",
      "Consultar o painel resumido de usuários da plataforma",
      "Percorrer toda a trilha de aulas, jornada e análises pessoais",
    ],
  },
  {
    role: "STUDENT",
    title: roleLabels.STUDENT,
    badge: "Aprendizagem corporativa",
    summary:
      "Membro da equipe dedicado à capacitação contínua, com acesso direto às trilhas de conhecimento, aulas práticas e acompanhamento da própria evolução.",
    icon: Users,
    capabilities: [
      "Assistir às aulas, realizar exercícios práticos e registrar anotações",
      "Visualizar o mapa da jornada e o progresso por módulo",
      "Acompanhar métricas individuais de estudo e conclusões",
      "Sincronizar automaticamente o próprio progresso entre dispositivos",
    ],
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
                {profile.capabilities.map((item) => (
                  <li key={item}>
                    <Check size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{item}</span>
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
                <th scope="col">{roleLabels.ADMIN}</th>
                <th scope="col">{roleLabels.MODERATOR}</th>
                <th scope="col">{roleLabels.STUDENT}</th>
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

                    {(["ADMIN", "MODERATOR", "STUDENT"] as const).map((role) => {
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
