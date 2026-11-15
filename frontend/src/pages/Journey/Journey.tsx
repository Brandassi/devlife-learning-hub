import { Link } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import { getConcepts, getKnowledgeAreas } from "../../services/knowledgeService";
import { conceptStatusMeta } from "../../utils/status";

export default function Journey() {
  const { data: concepts } = useAsyncData(getConcepts);
  const { data: areas } = useAsyncData(getKnowledgeAreas);

  if (!concepts || !areas) {
    return null;
  }

  const completed = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;
  const next = concepts.find((concept) => concept.status !== "COMPLETED");

  return (
    <>
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <h1 className="page-title">Jornada</h1>
      <p className="page-subtitle">
        {completed} de {concepts.length} aulas concluídas
      </p>

      {next && (
        <Card style={{ padding: "20px", marginBottom: "20px" }}>
          <span className="eyebrow">
            {next.status === "IN_PROGRESS" ? "Continuar aula" : "Próxima aula"}
          </span>
          <h2 className="card-title" style={{ marginTop: "8px" }}>
            <Link to={paths.concept(next.id)}>{next.title}</Link>
          </h2>
        </Card>
      )}

      <div className="stack">
        {areas.map((area) => {
          const members = concepts.filter(
            (concept) => concept.areaId === area.id,
          );
          const areaCompleted = members.filter(
            (concept) => concept.status === "COMPLETED",
          ).length;
          const percent =
            members.length === 0
              ? 0
              : Math.round((areaCompleted / members.length) * 100);

          return (
            <Card key={area.id} style={{ padding: "20px" }}>
              <h2 className="card-title">{area.title}</h2>
              <p className="stat__hint" style={{ marginTop: "8px" }}>
                {areaCompleted} / {members.length} aulas concluídas
              </p>
              <ProgressBar
                value={percent}
                label={`${area.title}: ${areaCompleted} de ${members.length} aulas concluídas`}
              />
              <ul className="insight-list" style={{ marginTop: "12px" }}>
                {members.map((concept) => (
                  <li key={concept.id}>
                    <Link
                      to={paths.concept(concept.id)}
                      className="insight-list__item"
                    >
                      <span className="insight-list__title">
                        <StatusDot status={concept.status} />
                        {concept.title}
                      </span>
                      <span className="insight-list__meta">
                        {conceptStatusMeta[concept.status].label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}
