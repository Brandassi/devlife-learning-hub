import { Link } from "react-router-dom";
import PlatformHeader from "../../components/platform/PlatformHeader";
import RuntimeStatusCard from "../../components/platform/RuntimeStatusCard";
import StatTile from "../../components/platform/StatTile";
import type { Tone } from "../../components/platform/StatTile";
import { healthTitles } from "../../components/sync/syncText";
import { useServerQuery } from "../../hooks/useServerQuery";
import { useSyncCenter } from "../../hooks/useSyncCenter";
import { navigationFor } from "../../platform/experience/navigation";
import { describeApiError } from "../../platform/auth/authClient";
import { getPlatformSummary } from "../../platform/auth/platformService";
import type { HealthLevel } from "../../platform/sync/syncHealth";
import { paths } from "../../routes";

const REFRESH_MS = 30_000;

const SYNC_TONES: Record<HealthLevel, Tone> = {
  healthy: "ok",
  attention: "warn",
  critical: "bad",
  disabled: "idle",
  checking: "idle",
};

const AREA_DETAILS: Record<string, string> = {
  [paths.sync]: "Saúde, pendências e histórico do que o DevLife grava no MySQL.",
  [paths.devices]: "Os navegadores que entraram e quem entrou em cada um.",
  [paths.ownership]: "A quem pertence cada dispositivo, sessão e dado de aprendizado.",
  [paths.recovery]: "Backup, restauração e o estado do armazenamento.",
  [paths.users]: "Criar estudantes e administradores, desativar e reativar.",
  [paths.roles]: "O que cada papel pode fazer.",
  [paths.platformAnalytics]: "Linha do tempo e métricas de todos os usuários.",
};

// The Platform Control Center: who is on the platform, which devices are in use,
// and whether everything is working, at a glance. Administrators only.
export default function Platform() {
  const { data: summary, error } = useServerQuery(getPlatformSummary, REFRESH_MS);
  const center = useSyncCenter();
  const platform = navigationFor("ADMIN", center.session).find((group) => group.id === "platform");

  const syncLevel = center.health.level;
  // The server could not even be asked: nothing else matters more.
  const platformTone: Tone = error !== undefined ? "bad" : syncLevel === "critical" ? "bad" : syncLevel === "attention" ? "warn" : "ok";
  const platformTitle =
    error !== undefined ? "Indisponível" : syncLevel === "critical" ? "Requer ação" : syncLevel === "attention" ? "Requer atenção" : "Saudável";
  const platformHint =
    error !== undefined
      ? describeApiError(error)
      : syncLevel === "critical" || syncLevel === "attention"
        ? "Veja a Central de sincronização."
        : "Servidor, banco e sincronização em ordem.";

  return (
    <div className="platform-page">
      <PlatformHeader
        root
        title="Plataforma"
        subtitle="O centro de controle do DevLife: usuários, dispositivos, sincronização e recuperação."
      />

      <dl className="sync-tiles sync-tiles--three" aria-label="Resumo da plataforma">
        <StatTile label="Total de usuários" value={summary?.users.total ?? "—"} hint={summary ? `${summary.users.active} ativos` : undefined} />
        <StatTile label="Estudantes" value={summary?.users.students ?? "—"} />
        <StatTile label="Administradores" value={summary?.users.administrators ?? "—"} />
        <StatTile
          label="Dispositivos ativos"
          value={summary?.activeDevices ?? "—"}
          hint={summary ? `${summary.activeSessions} ${summary.activeSessions === 1 ? "sessão aberta" : "sessões abertas"}` : undefined}
        />
        <StatTile label="Sincronização" value={healthTitles[syncLevel]} tone={SYNC_TONES[syncLevel]} />
        <StatTile label="Saúde da plataforma" value={platformTitle} tone={platformTone} hint={platformHint} />
      </dl>

      <RuntimeStatusCard />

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
