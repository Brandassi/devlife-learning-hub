import {
  CheckCircle2,
  ChevronDown,
  Circle,
  PlayCircle,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import ConceptInspectionPanel from "../../components/journey/ConceptInspectionPanel";
import ProgressBar from "../../components/ui/ProgressBar";
import { useActiveCourse } from "../../hooks/useActiveCourse";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { paths } from "../../routes";
import { getConcepts, getKnowledgeAreas } from "../../services/knowledgeService";
import { startLesson } from "../../services/progressService";
import { getActiveLesson } from "../../utils/learningPath";
import type { Concept } from "../../types/Concept";

function ConceptCard({
  concept,
  position,
  selected,
  onSelect,
}: {
  concept: Concept;
  position: number;
  selected: boolean;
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
      className={`journey-exec__lesson${selected ? " journey-exec__lesson--selected" : ""}`}
      data-state={concept.status.toLowerCase().replace("_", "-")}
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
  const [openAreaId, setOpenAreaId] = useState<string | null>(null);
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null,
  );
  const inspectionRef = useRef<HTMLElement>(null);
  useDialogFocus(inspectionRef, () => setSelectedConceptId(null), selectedConceptId !== null);
  const { data: concepts } = useAsyncData(getConcepts, activeCourse.id);
  const { data: areas } = useAsyncData(getKnowledgeAreas, activeCourse.id);

  useLayoutEffect(() => {
    if (!openAreaId) {
      return;
    }

    document
      .getElementById(`journey-area-${openAreaId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [openAreaId]);

  if (!concepts || !areas) {
    return null;
  }

  const completedCount = concepts.filter(
    (concept) => concept.status === "COMPLETED",
  ).length;
  const totalCount = concepts.length;
  const progressPercent =
    totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const activeLesson = getActiveLesson(concepts);
  const activeArea = activeLesson
    ? areas.find((area) => area.id === activeLesson.areaId)
    : null;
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
    setOpenAreaId(concept.areaId);
  };

  return (
    <div className="journey-exec">
      <Breadcrumb items={[{ label: "Início", to: paths.home }]} />
      <header className="journey-exec__page-heading">
        <div>
          <span className="journey-exec__eyebrow">CAPACITAÇÃO TÉCNICA</span>
          <h1 className="page-title">Jornada de aprendizagem</h1>
          <p className="page-subtitle">
            Acompanhe seu progresso e avance pela trilha de conhecimento.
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
              href={`#journey-area-${area.id}`}
              key={area.id}
              onClick={(event) => {
                event.preventDefault();
                document
                  .getElementById(`journey-area-${area.id}`)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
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
          {areas.map((area) => {
          const members = concepts.filter(
            (concept) => concept.areaId === area.id,
          );
          const moduleCompleted = members.filter(
            (concept) => concept.status === "COMPLETED",
          ).length;
          const percent =
            members.length === 0
              ? 0
              : Math.round((moduleCompleted / members.length) * 100);
          const isOpen = openAreaId === area.id;
          const lessonsId = `journey-lessons-${area.id}`;

          return (
            <section
              className="journey-exec__area"
              id={`journey-area-${area.id}`}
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
                      onClick={() =>
                        setOpenAreaId((current) =>
                          current === area.id ? null : area.id,
                        )
                      }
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
                {isOpen &&
                  members.map((concept) => (
                    <ConceptCard
                      concept={concept}
                      key={concept.id}
                      position={positionById.get(concept.id) ?? 0}
                      selected={selectedConceptId === concept.id}
                      onSelect={() => selectConcept(concept.id)}
                    />
                  ))}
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
