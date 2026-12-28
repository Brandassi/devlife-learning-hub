import { Link } from "react-router-dom";
import PlatformHeader from "../../components/platform/PlatformHeader";
import StatTile from "../../components/platform/StatTile";
import { useAuth } from "../../hooks/useAuth";
import { useServerQuery } from "../../hooks/useServerQuery";
import { navigationFor } from "../../platform/experience/navigation";
import { describeApiError } from "../../platform/auth/authClient";
import { getPlatformSummary } from "../../platform/auth/platformService";
import { paths } from "../../routes";

const AREA_DETAILS: Record<string, string> = {
  [paths.manager]: "Acompanhamento executivo, competências, foco e evidências de estudo para 1:1.",
  [paths.users]: "Gerenciar usuários: papéis, desativar e reativar.",
  [paths.platformAnalytics]: "Linha do tempo e métricas de todos os usuários.",
};

export default function Platform() {
  const { session } = useAuth();
  const { data: summary, error, refresh } = useServerQuery(getPlatformSummary);
  const platform = navigationFor("ADMIN", session).find((group) => group.id === "platform");

  return (
    <div className="platform-page">
      <PlatformHeader root title="Plataforma" subtitle="O centro de controle da Devlife: usuários, papéis e análises." />

      <button type="button" className="btn btn--sm" onClick={refresh}>
        Atualizar
      </button>

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      <dl className="sync-tiles sync-tiles--three" aria-label="Resumo da plataforma">
        <StatTile label="Total de usuários" value={summary?.users.total ?? "—"} hint={summary ? `${summary.users.active} ativos` : undefined} />
        <StatTile label="Colaboradores" value={summary?.users.students ?? "—"} />
        <StatTile label="Gestão" value={summary ? (summary.users.managers ?? 0) + (summary.users.moderators ?? 0) : "—"} hint="Gestores e moderadores" />
        <StatTile label="Administradores" value={summary?.users.administrators ?? "—"} />
        <StatTile label="Desativados" value={summary?.users.disabled ?? "—"} />
        <StatTile
          label="Aulas concluídas"
          value={summary?.learning?.completedLessons ?? "—"}
          hint={summary?.learning ? `${summary.learning.inProgressLessons} em andamento` : undefined}
        />
      </dl>

      <h2 className="home-section-title">Áreas da plataforma</h2>

      <ul className="platform-areas">
        {platform?.items
          .filter((item) => item.to !== paths.platform)
          .map((item) => (
            <li key={item.to}>
              <Link className="platform-area" to={item.to}>
                <item.icon size={20} strokeWidth={1.6} aria-hidden="true" />
                <span className="platform-area__title">{item.label}</span>
                <span className="platform-area__detail">{AREA_DETAILS[item.to]}</span>
              </Link>
            </li>
          ))}
      </ul>
    </div>
  );
}
