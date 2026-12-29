import { Link } from "react-router-dom";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useAsyncData } from "../../hooks/useAsyncData";
import { paths } from "../../routes";
import { getConcepts, getKnowledgeAreas } from "../../services/knowledgeService";
import type { Concept } from "../../types/Concept";
import type { KnowledgeArea } from "../../types/KnowledgeArea";
import { getMetroLineColor } from "./metroTheme";

interface MetroMapPreviewProps {
  courseId?: string;
  activeConceptId?: string;
  areaId?: string;
  title?: string;
  openLabel?: string;
}

function getStops(
  concepts: Concept[],
  areas: KnowledgeArea[],
  activeConceptId?: string,
  areaId?: string,
) {
  const active = concepts.find((concept) => concept.id === activeConceptId);
  const selectedAreaId =
    areaId ??
    active?.areaId ??
    concepts.find((concept) => concept.status === "IN_PROGRESS")?.areaId ??
    concepts.find((concept) => concept.status === "NOT_STARTED")?.areaId ??
    concepts[0]?.areaId;
  const areaConcepts = concepts.filter(
    (concept) => concept.areaId === selectedAreaId,
  );
  const activeIndex = areaConcepts.findIndex(
    (concept) => concept.id === activeConceptId,
  );
  const inProgressIndex = areaConcepts.findIndex(
    (concept) => concept.status === "IN_PROGRESS",
  );
  const nextLessonIndex = areaConcepts.findIndex(
    (concept) => concept.status === "NOT_STARTED",
  );
  const currentIndex =
    activeIndex >= 0
      ? activeIndex
      : Math.max(
          inProgressIndex >= 0 ? inProgressIndex : nextLessonIndex,
          0,
        );
  const previous = areaConcepts
    .slice(0, currentIndex)
    .filter((concept) => concept.status === "COMPLETED")
    .slice(-2);
  const current = areaConcepts[currentIndex];
  const next = areaConcepts
    .slice(currentIndex + 1)
    .filter((concept) => concept.status !== "COMPLETED")
    .slice(0, 2);
  const stops = [...previous, ...(current ? [current] : []), ...next];

  return {
    stops,
    area: areas.find((area) => area.id === selectedAreaId),
    currentId: current?.id,
  };
}

export default function MetroMapPreview({
  courseId,
  activeConceptId,
  areaId,
  title = "Trecho da sua linha atual",
  openLabel = "Ver jornada completa →",
}: MetroMapPreviewProps) {
  const activeCourse = useActiveCourse();
  const resolvedCourseId = courseId ?? activeCourse.id;
  const {
    data: concepts,
    loading: conceptsLoading,
    error: conceptsError,
    reload: reloadConcepts,
  } = useAsyncData(getConcepts, resolvedCourseId);
  const {
    data: areas,
    loading: areasLoading,
    error: areasError,
    reload: reloadAreas,
  } = useAsyncData(getKnowledgeAreas, resolvedCourseId);
  const journeyLink = paths.journey;

  if (conceptsError || areasError) {
    return (
      <section className="metro-preview" aria-label={title}>
        <header className="metro-preview__header">
          <div>
            <span className="metro-preview__eyebrow">JORNADA DE APRENDIZAGEM</span>
            <h3>{title}</h3>
          </div>
        </header>
        <p className="metro-preview__empty" role="alert">
          Não foi possível carregar o mapa desta trilha.{" "}
          <button
            type="button"
            className="btn btn--neutral btn--sm"
            onClick={() => {
              reloadConcepts();
              reloadAreas();
            }}
          >
            Tentar novamente
          </button>
        </p>
      </section>
    );
  }

  if (conceptsLoading || areasLoading || !concepts || !areas) {
    return (
      <section className="metro-preview" aria-label={title} aria-busy="true">
        <header className="metro-preview__header">
          <div>
            <span className="metro-preview__eyebrow">JORNADA DE APRENDIZAGEM</span>
            <h3>{title}</h3>
          </div>
          <Link className="metro-preview__open" to={journeyLink}>
            {openLabel}
          </Link>
        </header>
        <p className="metro-preview__empty" role="status" aria-live="polite">
          Carregando estações da trilha…
        </p>
      </section>
    );
  }

  const { stops, area, currentId } = getStops(
    concepts,
    areas,
    activeConceptId,
    areaId,
  );
  const color = getMetroLineColor(area?.id);
  const positions = stops.map((concept, index) => ({
    concept,
    x: 64 + index * 118,
  }));
  const mapWidth = Math.max(positions.length * 118 + 10, 300);

  return (
    <section className="metro-preview" aria-label={title}>
      <header className="metro-preview__header">
        <div>
          <span className="metro-preview__eyebrow">JORNADA DE APRENDIZAGEM</span>
          <h3>{title}</h3>
          {area && <p>{area.title}</p>}
        </div>
        <Link className="metro-preview__open" to={journeyLink}>
          {openLabel}
        </Link>
      </header>

      {positions.length > 0 ? (
        <div className="metro-preview__viewport">
          <svg
            className="metro-preview__svg"
            viewBox={`0 0 ${mapWidth} 142`}
            role="img"
            aria-label={`Trecho da linha ${area?.title ?? "atual"} com ${positions.length} estações`}
          >
            <path
              className="metro-preview__track"
              d={`M ${positions[0].x} 69 ${positions.slice(1).map(({ x }) => `L ${x} 69`).join(" ")}`}
              stroke={color}
            />
            {positions.map(({ concept, x }) => {
              const isActive = concept.id === currentId;
              const isComplete = concept.status === "COMPLETED";
              const yLabel = isActive ? 25 : 120;

              return (
                <g
                  className={`metro-preview__station${isActive ? " metro-preview__station--active" : ""}`}
                  key={concept.id}
                >
                  {isActive && (
                    <circle
                      className="metro-preview__pulse"
                      cx={x}
                      cy="69"
                      r="17"
                      stroke={color}
                    />
                  )}
                  <circle
                    cx={x}
                    cy="69"
                    r={isActive ? 9 : 7}
                    fill={isComplete ? color : "#FFFFFF"}
                    stroke={color}
                  />
                  <text
                    className="metro-preview__station-label"
                    x={x}
                    y={yLabel}
                    textAnchor="middle"
                  >
                    <title>{concept.title}</title>
                    {concept.title.length > 16
                      ? `${concept.title.slice(0, 15).trimEnd()}…`
                      : concept.title}
                  </text>
                  {isActive && (
                    <text
                      className="metro-preview__station-state"
                      x={x}
                      y="102"
                      textAnchor="middle"
                    >
                      {concept.status === "IN_PROGRESS" ? "ATUAL" : "PRÓXIMA"}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <p className="metro-preview__empty">
          Nenhuma estação disponível nesta linha.
        </p>
      )}
    </section>
  );
}
