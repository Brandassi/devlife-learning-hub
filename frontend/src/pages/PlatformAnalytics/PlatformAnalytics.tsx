import PlatformHeader from "../../components/platform/PlatformHeader";
import StatTile from "../../components/platform/StatTile";
import Card from "../../components/ui/Card";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getPlatformAnalytics, getPlatformSummary, getServerDevices } from "../../platform/auth/platformService";

const TABLE_LABELS: Record<string, string> = {
  progress: "Progresso das aulas",
  timeline_events: "Linha do tempo",
  exercise_attempts: "Exercícios",
  review_schedule: "Revisões agendadas",
  review_history: "Histórico de revisões",
  mastery: "Maestria",
  xp_history: "XP concedido",
  notes: "Anotações",
};

// What the whole platform has produced, read from MySQL: the global timeline,
// the volume of learning data and the figures of the platform itself.
export default function PlatformAnalytics() {
  const { data, error } = useServerQuery(getPlatformAnalytics);
  const { data: summary } = useServerQuery(getPlatformSummary);
  const { data: devices } = useServerQuery(getServerDevices);

  // The days of the last two weeks that have events, with how many lessons were
  // started and completed on each.
  const days = new Map<string, { started: number; completed: number }>();

  for (const row of data?.timelineByDay ?? []) {
    const day = days.get(row.day) ?? { started: 0, completed: 0 };

    if (row.type === "lesson_completed") {
      day.completed += row.total;
    } else {
      day.started += row.total;
    }

    days.set(row.day, day);
  }

  const peak = Math.max(1, ...[...days.values()].map((day) => Math.max(day.started, day.completed)));

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Análises do sistema"
        subtitle="O que a plataforma inteira produziu: linha do tempo global, volume de dados e métricas."
      />

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      <h2 className="home-section-title">Métricas da plataforma</h2>

      <dl className="sync-tiles" aria-label="Métricas da plataforma">
        <StatTile label="Usuários" value={summary?.users.total ?? "—"} hint={summary ? `${summary.users.disabled} desativados` : undefined} />
        <StatTile label="Sessões abertas" value={summary?.activeSessions ?? "—"} />
        <StatTile label="Dispositivos ativos" value={summary?.activeDevices ?? "—"} hint={devices ? `${devices.length} sessões recentes` : undefined} />
        <StatTile label="Aulas concluídas" value={data?.completedConcepts ?? "—"} />
        <StatTile label="XP total" value={data ? Math.round(data.xp) : "—"} />
      </dl>

      <div className="sync-grid">
        <Card>
          <h3 className="card-title">Linha do tempo global</h3>

          {data && days.size === 0 && <p className="study-section__empty sync-empty">Nenhuma aula nos últimos 14 dias.</p>}

          {days.size > 0 && (
            <ol className="pa-days" aria-label="Aulas por dia, nos últimos 14 dias">
              {[...days.entries()].map(([day, counts]) => (
                <li key={day}>
                  <span className="pa-days__day">{day.slice(5).split("-").reverse().join("/")}</span>

                  <span className="pa-days__bars" aria-hidden="true">
                    <span className="pa-days__bar" data-kind="started" style={{ width: `${(counts.started / peak) * 100}%` }} />
                    <span className="pa-days__bar" data-kind="completed" style={{ width: `${(counts.completed / peak) * 100}%` }} />
                  </span>

                  <span className="pa-days__count">
                    {counts.started} iniciadas · {counts.completed} concluídas
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card>
          <h3 className="card-title">Dados de aprendizado no MySQL</h3>

          {data && (
            <table className="roles-table pa-rows">
              <tbody>
                {Object.entries(data.rows).map(([table, total]) => (
                  <tr key={table}>
                    <th scope="row">
                      <span className="roles-table__title">{TABLE_LABELS[table] ?? table}</span>
                      <code>{table}</code>
                    </th>
                    <td>{total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
