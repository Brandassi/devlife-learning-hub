import PlatformHeader from "../../components/platform/PlatformHeader";
import StatTile from "../../components/platform/StatTile";
import Card from "../../components/ui/Card";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getPlatformAnalytics, getPlatformSummary } from "../../platform/auth/platformService";

const TABLE_LABELS: Record<string, string> = {
  progress: "Progresso das aulas",
  timeline: "Linha do tempo",
  practice: "Exercícios",
  reviews: "Revisões",
  events: "Eventos de aprendizado",
};

function getTableLabel(key: string): string {
  return TABLE_LABELS[key] ?? "Outros dados de aprendizado";
}

// What the whole platform has produced, counted from Cloud Firestore: the global timeline, the volume of learning
// data and the figures of the platform itself.
export default function PlatformAnalytics() {
  const { data, error } = useServerQuery(getPlatformAnalytics);
  const { data: summary } = useServerQuery(getPlatformSummary);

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
  const labeledRows = new Map<string, number>();
  for (const [key, total] of Object.entries(data?.rows ?? {})) {
    const label = getTableLabel(key);
    labeledRows.set(label, (labeledRows.get(label) ?? 0) + total);
  }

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
        <StatTile label="Colaboradores" value={summary?.users.students ?? "—"} />
        <StatTile label="Aulas concluídas" value={data?.completedConcepts ?? "—"} />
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
          <h3 className="card-title">Dados de aprendizado no Firebase</h3>
          <p>As anotações pessoais não são incluídas para preservar a privacidade.</p>

          {data && labeledRows.size === 0 && (
            <p className="study-section__empty sync-empty">
              Ainda não há registros de aprendizado para exibir.
            </p>
          )}

          {data && labeledRows.size > 0 && (
            <table className="roles-table pa-rows">
              <tbody>
                {[...labeledRows.entries()].map(([label, total]) => (
                  <tr key={label}>
                    <th scope="row">
                      <span className="roles-table__title">{label}</span>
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
