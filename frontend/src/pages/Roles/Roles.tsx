import { Check, GraduationCap, Minus, ShieldCheck, Target, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import PlatformHeader from "../../components/platform/PlatformHeader";
import { roleLabels } from "../../components/platform/permissionLabels";
import Card from "../../components/ui/Card";
import type { UserRole } from "../../platform/identity/identity";
import { MATRIX_ROLES, accessMatrix } from "../../platform/identity/roleMatrix";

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
    role: "STUDENT",
    title: roleLabels.STUDENT,
    badge: "Aprendizagem",
    summary: "Pessoa em capacitação, com acesso às trilhas, à prática e ao acompanhamento da própria evolução. Toda conta nova começa neste papel.",
    icon: GraduationCap,
    capabilities: [
      "Assistir às aulas, percorrer a jornada e registrar notas de estudo",
      "Praticar com fichas de treino, Playbook, incidentes e auditoria de APIs",
      "Consultar o glossário e acompanhar as próprias métricas",
      "Trocar a própria senha em Minha conta → Segurança",
    ],
  },
  {
    role: "MODERATOR",
    title: roleLabels.MODERATOR,
    badge: "Moderação de conteúdo",
    summary:
      "Papel reservado à moderação de conteúdo, dúvidas e comunidade. Hoje tem o mesmo acesso do Colaborador, sem ferramentas administrativas. Não administra contas nem altera papéis.",
    icon: UserCheck,
    capabilities: [
      "Tudo o que o Colaborador acessa: aulas, jornada, prática e glossário",
      "Trocar a própria senha em Minha conta → Segurança",
      "Sem acesso a Usuários, Papéis ou Plataforma",
    ],
  },
  {
    role: "MANAGER",
    title: roleLabels.MANAGER,
    badge: "Acompanhamento da equipe",
    summary: "Liderança que acompanha o desenvolvimento da equipe. Trabalha na Visão de Gestão e não administra contas.",
    icon: Target,
    capabilities: [
      "Ver métricas da equipe e o progresso dos colaboradores",
      "Registrar direcionamentos e acompanhar o 1:1, com relatório executivo para impressão",
      "Consultar o glossário e trocar a própria senha em Minha conta → Segurança",
      "Sem acesso às aulas, a Usuários, Papéis ou Plataforma",
    ],
  },
  {
    role: "ADMIN",
    title: roleLabels.ADMIN,
    badge: "Governança total",
    summary: "Responsável pela administração da Devlife: contas, papéis e visão global da plataforma. Tem acesso a todas as áreas.",
    icon: ShieldCheck,
    capabilities: [
      "Editar, desativar e reativar contas e ajustar papel e trilha (as pessoas se cadastram sozinhas)",
      "Promover outras pessoas a administrador, gestor ou moderador",
      "Acompanhar o painel da plataforma, as análises globais e a Visão de Gestão",
      "Não desativa a própria conta nem muda o próprio papel: outro administrador faz isso",
    ],
  },
];

// What each role may open, read from the same rule the route guard applies. Read-only: there is one role per user and
// the roles are fixed, so there is nothing to edit here; the page exists so nobody has to guess what each role can do.
export default function Roles() {
  const rows = accessMatrix();

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Papéis"
        subtitle="Perfis de acesso e responsabilidades na Devlife. Cada pessoa possui um único papel alinhado à sua atuação."
      />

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

      <div className="users-scroll">
        <table className="roles-table" aria-label="Matriz de acesso por papel">
          <thead>
            <tr>
              <th scope="col">Área</th>
              {MATRIX_ROLES.map((role) => (
                <th key={role} scope="col">
                  {roleLabels[role]}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map(({ area, allowed }) => (
              <tr key={area.id}>
                <th scope="row">
                  <span className="roles-table__title">{area.title}</span>
                  <span className="roles-table__detail">{area.detail}</span>
                </th>

                {MATRIX_ROLES.map((role) => (
                  <td key={role} data-allowed={allowed[role] ? "true" : "false"}>
                    {allowed[role] ? (
                      <Check size={16} strokeWidth={2} aria-label="Permitido" />
                    ) : (
                      <Minus size={16} strokeWidth={1.6} aria-label="Não permitido" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
