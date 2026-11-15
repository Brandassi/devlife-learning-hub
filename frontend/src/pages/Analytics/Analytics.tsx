import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import {
  getCorporateAnalytics,
  type CorporateAnalytics,
} from "../../services/corporateAnalyticsService";

const loadAnalytics = () => getCorporateAnalytics();

function formatFocusTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) {
    return minutes === 0 && seconds > 0
      ? `${seconds} s`
      : `${minutes} min`;
  }

  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

function AnalyticsContent({ data }: { data: CorporateAnalytics }) {
  return (
    <div className="stack">
      <div className="stat-grid">
        <Card style={{ padding: "20px" }}>
          <span className="eyebrow">Aulas concluídas</span>
          <p className="stat__value">
            {data.completedLessons} / {data.totalLessons}
          </p>
        </Card>

        <Card style={{ padding: "20px" }}>
          <span className="eyebrow">Tempo real de foco</span>
          <p className="stat__value">{formatFocusTime(data.focusSeconds)}</p>
        </Card>

        <Card style={{ padding: "20px" }}>
          <span className="eyebrow">Aulas em andamento</span>
          <p className="stat__value">{data.inProgressLessons}</p>
        </Card>
      </div>

      <Card style={{ padding: "20px" }}>
        <h2 className="card-title">Módulos da trilha</h2>
        <ul className="insight-list" style={{ marginTop: "12px" }}>
          {data.modules.map((module) => (
            <li key={module.id} className="insight-list__item">
              <div style={{ display: "grid", gap: "8px", width: "100%" }}>
                <span className="insight-list__title">{module.title}</span>
                <ProgressBar
                  value={module.percent}
                  label={`${module.title}: ${module.completed} de ${module.total} aulas concluídas`}
                />
                <span className="insight-list__meta">
                  {module.completed} / {module.total} aulas concluídas
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function Analytics() {
  const state = useAsyncData(loadAnalytics);

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <h1 className="page-title">Análises</h1>
      <AsyncBoundary state={state}>
        {(data) => <AnalyticsContent data={data} />}
      </AsyncBoundary>
    </>
  );
}
