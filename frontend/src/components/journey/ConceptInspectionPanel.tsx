import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useState } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getConceptDetail } from "../../services/knowledgeService";
import { startLesson } from "../../services/progressService";
import type { ConceptLink } from "../../types/Concept";
import { conceptStatusMeta } from "../../utils/status";
import Button from "../ui/Button";
import { getMetroLineColor } from "../graph/metroTheme";

const COLLAPSED_CONNECTION_LIMIT = 3;

interface ConceptInspectionPanelProps {
  conceptId: string;
  onClose: () => void;
  onSelectConcept: (conceptId: string) => void;
}

function ConnectionGroup({
  label,
  concepts,
  onSelectConcept,
}: {
  label: string;
  concepts: ConceptLink[];
  onSelectConcept: (conceptId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (concepts.length === 0) return null;
  const hasMore = concepts.length > COLLAPSED_CONNECTION_LIMIT;
  const visibleConcepts =
    hasMore && !expanded
      ? concepts.slice(0, COLLAPSED_CONNECTION_LIMIT)
      : concepts;

  return (
    <div className="concept-inspection__connection-group">
      <h3>{label}</h3>
      <ul className="concept-inspection__connections">
        {visibleConcepts.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="concept-inspection__connection"
              title={`${item.title} · ${item.area.title}`}
              onClick={() => onSelectConcept(item.id)}
            >
              <span
                className="status-dot"
                style={{ background: getMetroLineColor(item.area.id) }}
                aria-hidden="true"
              />
              {item.title}
            </button>
          </li>
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          className="concept-inspection__show-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? (
            <>
              <ChevronUp size={14} aria-hidden="true" />
              Mostrar menos
            </>
          ) : (
            <>
              <ChevronDown size={14} aria-hidden="true" />
              Mostrar mais {concepts.length - COLLAPSED_CONNECTION_LIMIT}
            </>
          )}
        </button>
      )}
    </div>
  );
}

export default function ConceptInspectionPanel({
  conceptId,
  onClose,
  onSelectConcept,
}: ConceptInspectionPanelProps) {
  const { data: concept } = useAsyncData(getConceptDetail, conceptId);

  if (!concept) {
    return (
      <div className="concept-inspection__loading" role="status">
        Carregando detalhes da aula…
      </div>
    );
  }

  const status = conceptStatusMeta[concept.status];

  return (
    <div className="concept-inspection">
      <header className="concept-inspection__header">
        <div className="concept-inspection__module">
          <span
            className="concept-inspection__module-color"
            style={{ background: getMetroLineColor(concept.area.id) }}
            aria-hidden="true"
          />
          <span>{concept.area.title}</span>
        </div>
        <button
          type="button"
          className="concept-inspection__close"
          aria-label="Fechar inspeção da aula"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <span
        className={`concept-inspection__status concept-inspection__status--${concept.status.toLowerCase().replace("_", "-")}`}
        style={{ color: status.color }}
      >
        {status.label}
      </span>
      <h2 className="concept-inspection__title">{concept.title}</h2>
      <p className="concept-inspection__summary">{concept.description}</p>

      <div className="concept-inspection__connection-section">
        <div className="concept-inspection__connections-heading">
          <h3>Conexões diretas</h3>
          <span>
            {concept.context.connections}{" "}
            {plural(concept.context.connections, "relação", "relações")}
            {concept.context.crossAreaConnections > 0 &&
              ` · ${concept.context.crossAreaConnections} entre módulos`}
          </span>
        </div>
        <ConnectionGroup
          label="Pré-requisitos"
          concepts={concept.relations.before}
          onSelectConcept={onSelectConcept}
        />
        <ConnectionGroup
          label="Desbloqueia"
          concepts={concept.relations.after}
          onSelectConcept={onSelectConcept}
        />
        <ConnectionGroup
          label="Aulas relacionadas"
          concepts={concept.relations.related}
          onSelectConcept={onSelectConcept}
        />
        {concept.context.connections === 0 && (
          <p className="concept-inspection__no-connections">
            Esta aula não possui conexões diretas cadastradas.
          </p>
        )}
      </div>

      <div className="concept-inspection__actions">
        <Button
          to={paths.concept(concept.id)}
          variant="primary"
          size="sm"
          onClick={() => {
            if (concept.status === "NOT_STARTED") {
              startLesson(concept.id);
            }
          }}
        >
          {concept.status === "IN_PROGRESS" ? "Continuar aula" : "Abrir aula"}
        </Button>

        <Button
          to={paths.knowledgeArea(concept.area.id)}
          variant="neutral"
          size="sm"
        >
          Ver módulo
        </Button>
      </div>
    </div>
  );
}
