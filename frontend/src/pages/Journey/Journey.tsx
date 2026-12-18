import {
  CheckCircle2,
  ChevronDown,
  Circle,
  PlayCircle,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ConceptInspectionPanel from "../../components/journey/ConceptInspectionPanel";
import ProgressBar from "../../components/ui/ProgressBar";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { paths } from "../../routes";
import { getConcepts, getKnowledgeAreas } from "../../services/knowledgeService";
import { filterJourneyConcepts } from "../../services/journeyEngine";
import { startLesson } from "../../services/progressService";
import { getActiveLesson } from "../../utils/learningPath";
import type { Concept } from "../../types/Concept";

const INITIAL_LESSON_LIMIT = 12;

const STATUS_FILTERS = [
  { value: "ALL", label: "Todas" },
  { value: "NOT_STARTED", label: "Não iniciadas" },
  { value: "IN_PROGRESS", label: "Em andamento" },
  { value: "COMPLETED", label: "Concluídas" },
] as const;

function statusFilterFrom(value: string | null) {
  return STATUS_FILTERS.find((option) => option.value === value)?.value ?? "ALL";
}

function ConceptCard({
  concept,
  position,
  selected,
  focus,
  onSelect,
}: {
  concept: Concept;
  position: number;
  selected: boolean;
  focus: "current" | "next" | null;
  onSelect: () => void;
}) {
  const completed = concept.status === "COMPLETED";
  const inProgress = concept.status === "IN_PROGRESS";
  const statusLabel = completed
    ? "Concluído"
    : inProgress
      ? "Em andamento"
      : "Não iniciado";
  const StatusIcon = completed ? CheckCircle2 : inProgress ? PlayCircle : Circle;

  return (
    <button
      type="button"
      className={`journey-exec__lesson${selected ? " journey-exec__lesson--selected" : ""}${focus ? " journey-exec__lesson--focus" : ""}`}
      data-state={concept.status.toLowerCase().replace("_", "-")}
      data-focus={focus ?? undefined}
      aria-current={inProgress ? "step" : undefined}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="journey-exec__lesson-position">
        #{String(position).padStart(2, "0")}
      </span>
      <span className="journey-exec__lesson-title">{concept.title}</span>
      <span
        className={`journey-exec__status journey-exec__status--${concept.status.toLowerCase().replace("_", "-")}`}
      >
        <StatusIcon size={14} aria-hidden="true" />
        {statusLabel}
      </span>
    </button>
  );
}

export default function Journey() {
  const activeCourse = useActiveCourse();
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null,
  );
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [searchParams, setSearchParams] = useSearchParams();
  const inspectionRef = useRef<HTMLElement>(null);
  useDialogFocus(inspectionRef, () => setSelectedConceptId(null), selectedConceptId !== null);
  const { data: concepts } = useAsyncData(getConcepts, activeCourse.id);
  const { data: areas } = useAsyncData(getKnowledgeAreas, activeCourse.id);
  const activeLesson = concepts ? getActiveLesson(concepts) : null;
  const activeIndex = activeLesson
    ? concepts?.findIndex((concept) => concept.id === activeLesson.id) ?? -1
    : -1;
  const nextLesson =
    concepts && activeIndex >= 0 ? concepts[activeIndex + 1] ?? null : null;
  const requestedModule = searchParams.get("module");
  const moduleFilter =
    areas?.some((area) => area.id === requestedModule)
      ? requestedModule!
      : "all";
  const statusFilter = statusFilterFrom(searchParams.get("status"));
  const openParam = searchParams.get("open");
  const requestedFocus = searchParams.get("focus");
  const restoreAreaId =
    areas?.some((area) => area.id === requestedFocus)
      ? requestedFocus
      : moduleFilter !== "all"
        ? moduleFilter
        : null;
  const defaultOpenAreaIds = useMemo(() => {
    if (!areas?.length) {
      return [];
    }

    if (moduleFilter !== "all") {
      return [moduleFilter];
    }

    const focusIds = [activeLesson?.areaId, nextLesson?.areaId].filter(
      (id): id is string => id !== undefined,
    );
    const uniqueFocusIds = [...new Set(focusIds)];

    return uniqueFocusIds.length > 0 ? uniqueFocusIds : [areas[0].id];
  }, [activeLesson?.areaId, areas, moduleFilter, nextLesson?.areaId]);
  const openAreaIds = useMemo(() => {
    if (openParam === null) {
      return new Set(defaultOpenAreaIds);
    }

    const validAreaIds = new Set((areas ?? []).map((area) => area.id));
    return new Set(
      openParam
        .split(",")
        .filter((id) => id !== "" && validAreaIds.has(id)),
    );
  }, [areas, defaultOpenAreaIds, openParam]);

  useLayoutEffect(() => {
    if (!restoreAreaId) {
      return;
    }

    document
      .getElementById(`journey-area-${restoreAreaId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [areas, restoreAreaId]);

  if (!concepts || !areas) {
    return null;
  }

  const completedCount = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;
  const totalCount = concepts.length;
  const progressPercent =
    totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const activeArea = activeLesson
    ? areas.find((area) => area.id === activeLesson.areaId)
    : null;
  const filteredConcepts = filterJourneyConcepts(
    concepts,
    moduleFilter === "all" ? null : moduleFilter,
    statusFilter,
  );
  const positionById = new Map(
    concepts.map((concept, index) => [concept.id, index + 1]),
  );
  const selectedConcept = concepts.find(
    (concept) => concept.id === selectedConceptId,
  );
  const selectConcept = (conceptId: string) => {
    const concept = concepts.find((item) => item.id === conceptId);
    if (!concept) return;

    setSelectedConceptId(conceptId);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("module", concept.areaId);
    nextParams.set("open", concept.areaId);
    nextParams.set("focus", concept.areaId);
    setSearchParams(nextParams);
  };
  const updateStatusFilter = (value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value === "ALL") {
      nextParams.delete("status");
    } else {
      nextParams.set("status", value);
    }
    setSearchParams(nextParams);
  };
  const updateModuleFilter = (value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value === "all") {
      nextParams.delete("module");
      nextParams.delete("open");
      nextParams.delete("focus");
    } else {
      nextParams.set("module", value);
      nextParams.set("open", value);
      nextParams.set("focus", value);
    }
    setSearchParams(nextParams);
  };
  const toggleArea = (areaId: string) => {
    const nextOpenAreaIds = new Set(openAreaIds);
    if (nextOpenAreaIds.has(areaId)) {
      nextOpenAreaIds.delete(areaId);
    } else {
      nextOpenAreaIds.add(areaId);
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("open", [...nextOpenAreaIds].join(","));
    nextParams.set("focus", areaId);
    setSearchParams(nextParams);
  };

  return (
    <div className="journey-exec">
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <header className="journey-exec__page-heading">
        <div>
          <span className="journey-exec__eyebrow">CAPACITAÇÃO TÉCNICA</span>
          <h1 className="page-title">Jornada de aprendizagem</h1>
          <p className="page-subtitle">
            Saiba o que fazer agora: siga a sequência guiada, retome a aula atual
            e veja as próximas etapas da sua formação.
          </p>
        </div>
      </header>

      <section
        className="journey-exec__hero"
        aria-label={`Progresso geral da jornada de ${activeCourse.title}`}
      >
        <div className="journey-exec__summary">
          <span className="journey-exec__eyebrow">SUA TRILHA {activeCourse.title.toUpperCase()}</span>
          <h2>
            {completedCount} de {totalCount} aulas concluídas
          </h2>
          <span className="journey-exec__summary-percent">
            {progressPercent}% do conteúdo finalizado
          </span>
          <ProgressBar
            value={progressPercent}
            label={`Progresso geral: ${completedCount} de ${totalCount} aulas concluídas`}
          />
        </div>

        {activeLesson && (
          <div className="journey-exec__focus">
            <div className="journey-exec__focus-copy">
              <span className="journey-exec__eyebrow">
                {activeLesson.status === "IN_PROGRESS"
                  ? "CONTINUE DE ONDE PAROU"
                  : "PRÓXIMA AULA DA TRILHA"}
              </span>
              <strong>{activeLesson.title}</strong>
              {activeArea && <span>{activeArea.title}</span>}
            </div>
            <Button
              to={paths.concept(activeLesson.id)}
              variant="primary"
              onClick={() => {
                if (activeLesson.status === "NOT_STARTED") {
                  startLesson(activeLesson.id);
                }
              }}
            >
              {activeLesson.status === "IN_PROGRESS"
                ? "Continuar aula"
                : "Começar aula"}
            </Button>
          </div>
        )}
      </section>

      <div className="journey-exec__filters" aria-label="Filtros da Jornada">
        <label>
          <span>Módulo</span>
          <select
            aria-label="Filtrar por módulo"
            value={moduleFilter}
            onChange={(event) => updateModuleFilter(event.target.value)}
          >
            <option value="all">Todos os módulos</option>
            {areas.map((area) => (
              <option value={area.id} key={area.id}>
                {area.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(event) => updateStatusFilter(event.target.value)}
          >
            {STATUS_FILTERS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav className="journey-exec__module-nav" aria-label="Módulos da trilha">
        {areas.map((area) => {
          const members = concepts.filter(
            (concept) => concept.areaId === area.id,
          );
          const moduleCompleted = members.filter(
            (concept) => concept.status === "COMPLETED",
          ).length;

          return (
            <a
              className="journey-exec__module-pill"
              href={`?module=${encodeURIComponent(area.id)}&open=${encodeURIComponent(area.id)}&focus=${encodeURIComponent(area.id)}#journey-area-${area.id}`}
              key={area.id}
              onClick={(event) => {
                event.preventDefault();
                updateModuleFilter(area.id);
              }}
            >
              <span>{area.title}</span>
              <strong>
                {moduleCompleted}/{members.length}
              </strong>
            </a>
          );
        })}
      </nav>

      <div className="journey-exec__workspace" id="journey-areas">
        <div className="journey-exec__areas">
          {filteredConcepts.length === 0 && (
            <p className="journey-exec__empty" role="status">
              Nenhuma aula corresponde aos filtros selecionados.
            </p>
          )}
          {areas.map((area) => {
          const members = concepts.filter(
            (concept) => concept.areaId === area.id,
          );
          const matchingMembers = filteredConcepts.filter(
            (concept) => concept.areaId === area.id,
          );
          if (matchingMembers.length === 0) {
            return null;
          }
          const moduleCompleted = members.filter(
            (concept) => concept.status === "COMPLETED",
          ).length;
          const percent =
            members.length === 0
              ? 0
              : Math.round((moduleCompleted / members.length) * 100);
          const isOpen = openAreaIds.has(area.id);
          const focus =
            activeLesson?.areaId === area.id
              ? "current"
              : nextLesson?.areaId === area.id
                ? "next"
                : null;
          const lessonsId = `journey-lessons-${area.id}`;
          const visibleCount = visibleCounts[area.id] ?? INITIAL_LESSON_LIMIT;
          const pinnedIds = new Set(
            [activeLesson?.id, nextLesson?.id].filter(
              (id): id is string => id !== undefined,
            ),
          );
          const visibleMembers = matchingMembers
            .slice(0, visibleCount)
            .concat(
              matchingMembers.filter(
                (concept) =>
                  pinnedIds.has(concept.id) &&
                  !matchingMembers.slice(0, visibleCount).some(
                    (visibleConcept) => visibleConcept.id === concept.id,
                  ),
              ),
            )
            .sort(
              (first, second) =>
                (positionById.get(first.id) ?? 0) -
                (positionById.get(second.id) ?? 0),
            );
          const visibleIds = new Set(visibleMembers.map((concept) => concept.id));
          const hasMoreLessons = matchingMembers.some(
            (concept) => !visibleIds.has(concept.id),
          );

          return (
            <section
              className="journey-exec__area"
              id={`journey-area-${area.id}`}
              data-focus={focus ?? undefined}
              key={area.id}
              aria-labelledby={`journey-area-title-${area.id}`}
            >
              <header className="journey-exec__area-header">
                <div className="journey-exec__area-title">
                  <span className="journey-exec__eyebrow">MÓDULO</span>
                  <h2 id={`journey-area-title-${area.id}`}>
                    <button
                      type="button"
                      className="journey-exec__area-toggle"
                      aria-expanded={isOpen}
                      aria-controls={lessonsId}
                      onClick={() => toggleArea(area.id)}
                    >
                      {area.title}
                      <span className="journey-exec__area-toggle-icon">
                        <ChevronDown
                          className="journey-exec__area-chevron"
                          size={19}
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  </h2>
                  {focus && (
                    <span className="journey-exec__focus-badge">
                      {focus === "current" ? "AULA ATUAL" : "PRÓXIMA AULA"}
                    </span>
                  )}
                </div>
                <strong className="journey-exec__area-percent">
                  {percent}%
                </strong>
              </header>
              <div className="journey-exec__area-progress">
                <span>
                  {moduleCompleted} de {members.length} aulas concluídas
                </span>
                <ProgressBar
                  value={percent}
                  label={`${area.title}: ${moduleCompleted} de ${members.length} aulas concluídas`}
                />
              </div>
              <div
                className="journey-exec__lessons"
                id={lessonsId}
                hidden={!isOpen}
              >
                {isOpen && (
                  <>
                    {visibleMembers.map((concept) => (
                    <ConceptCard
                      concept={concept}
                      key={concept.id}
                      position={positionById.get(concept.id) ?? 0}
                      selected={selectedConceptId === concept.id}
                      focus={
                        concept.id === activeLesson?.id
                          ? "current"
                          : concept.id === nextLesson?.id
                            ? "next"
                            : null
                      }
                      onSelect={() => selectConcept(concept.id)}
                    />
                    ))}
                    {hasMoreLessons && (
                      <button
                        type="button"
                        className="journey-exec__show-more"
                        onClick={() =>
                          setVisibleCounts((current) => ({
                            ...current,
                            [area.id]: visibleCount + INITIAL_LESSON_LIMIT,
                          }))
                        }
                      >
                        Mostrar mais{" "}
                        {Math.min(
                          INITIAL_LESSON_LIMIT,
                          matchingMembers.length - visibleMembers.length,
                        )}{" "}
                        aulas
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          );
          })}
        </div>
        {selectedConcept && (
          <div className="journey-inspection-overlay">
            <button
              type="button"
              className="journey-inspection-backdrop"
              aria-label="Fechar inspeção da aula"
              onClick={() => setSelectedConceptId(null)}
            />
            <aside
              ref={inspectionRef}
              className="journey-exec__inspection"
              role="dialog"
              aria-modal="true"
              aria-label={`Inspeção da aula: ${selectedConcept.title}`}
              tabIndex={-1}
            >
              <ConceptInspectionPanel
                key={selectedConcept.id}
                conceptId={selectedConcept.id}
                onClose={() => setSelectedConceptId(null)}
                onSelectConcept={selectConcept}
              />
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
