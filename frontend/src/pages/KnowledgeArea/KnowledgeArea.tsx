import { Link, useParams } from "react-router-dom";
import MetroMapPreview from "../../components/graph/MetroMapPreview";
import AsyncBoundary from "../../components/ui/AsyncBoundary";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Card from "../../components/ui/Card";
import ProgressBar from "../../components/ui/ProgressBar";
import StatusDot from "../../components/ui/StatusDot";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import { getKnowledgeAreaDetail } from "../../services/knowledgeService";
import { colors } from "../../theme";
import { conceptStatusMeta } from "../../utils/status";

export default function KnowledgeArea() {
  const { id = "" } = useParams();
  const state = useAsyncData(getKnowledgeAreaDetail, id);

  return (
    <AsyncBoundary state={state}>
      {(area) => {
        const hasRelations = area.concepts.some(
          (concept) => concept.related.length > 0,
        );

        return (
          <>
            <Breadcrumb
              items={[{ label: "Conhecimento", to: paths.knowledge }]}
            />

            <h1 className="page-title">
              {area.title}
            </h1>

            <p className="page-subtitle">
              Consulta por tema: explore os conceitos desta área e suas
              relações com outros assuntos.
            </p>

            <div className="area-summary">
              <span>
                {area.learnedConcepts} de {area.totalConcepts} conceitos
                concluídos
              </span>

              <ProgressBar
                value={area.progress}
                label={`Progresso em ${area.title}`}
              />

            </div>

            <Card style={{ padding: "20px 16px 16px", borderRadius: "24px" }}>

              <h2 className="card-title" style={{ padding: "0 8px" }}>
                Conceitos
              </h2>

              {area.concepts.length === 0 ? (
                <p
                  style={{
                    marginTop: "24px",
                    color: colors.textSecondary,
                  }}
                >
                  Nenhum conceito cadastrado ainda.
                </p>
              ) : (
                <ul className="insight-list">
                  {area.concepts.map((concept) => {
                    const status = conceptStatusMeta[concept.status];

                    return (
                      <li key={concept.id}>
                        <Link
                          to={paths.concept(concept.id)}
                          className="insight-list__item"
                          style={{ flexDirection: "column", alignItems: "stretch", gap: "4px" }}
                        >
                          <span
                            style={{
                              display: "flex",
                              width: "100%",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "16px",
                            }}
                          >
                            <span className="insight-list__title">
                              <StatusDot status={concept.status} />
                              <span style={{ fontSize: "16px", fontWeight: 600 }}>
                                {concept.title}
                              </span>
                            </span>

                            <span
                              className="insight-list__meta"
                              style={{ color: status.color }}
                            >
                              {status.label}
                            </span>
                          </span>

                          <span className="insight-list__summary">
                            {concept.description}
                          </span>

                          {concept.related.length > 0 && (
                            <span
                              className="insight-list__meta"
                              style={{ marginTop: "4px", textAlign: "left" }}
                            >
                              Relaciona-se com:{" "}
                              {concept.related
                                .map((related) => related.title)
                                .join(", ")}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {hasRelations && (
              <>
                <div
                  style={{
                    height: "16px",
                  }}
                />

                <MetroMapPreview
                  title="Trecho desta linha"
                  openLabel="Abrir mapa →"
                  areaId={area.id}
                />
              </>
            )}
          </>
        );
      }}
    </AsyncBoundary>
  );
}
