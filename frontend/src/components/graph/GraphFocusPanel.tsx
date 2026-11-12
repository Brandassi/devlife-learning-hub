import { Link } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { plural } from "../../i18n/ptBR";
import { paths } from "../../routes";
import { getConceptDetail } from "../../services/knowledgeService";
import { conceptStatusMeta } from "../../utils/status";
import Button from "../ui/Button";
import { getAreaHue } from "./graphTheme";

// The panel stays short: the rest of the relations is one click away in the graph.
const MAX_NEIGHBORS = 4;

interface GraphFocusPanelProps {
  conceptId: string;
}

export default function GraphFocusPanel({ conceptId }: GraphFocusPanelProps) {
  const { data: concept } = useAsyncData(getConceptDetail, conceptId);

  if (!concept) {
    return null;
  }

  const status = conceptStatusMeta[concept.status];
  const neighbors = [
    ...concept.relations.before,
    ...concept.relations.after,
    ...concept.relations.related,
  ];
  const shownNeighbors = neighbors.slice(0, MAX_NEIGHBORS);
  const hiddenNeighbors = neighbors.length - shownNeighbors.length;

  return (
    <div className="graph-panel">
      <p className="graph-panel__area">
        <span
          className="status-dot"
          style={{ background: getAreaHue(concept.area.id) }}
          aria-hidden="true"
        />
        <span className="graph-panel__area-title">{concept.area.title}</span>
        <span style={{ color: status.color }}>{status.label}</span>
      </p>

      <h2 className="graph-panel__title" title={concept.title}>
        {concept.title}
      </h2>

      <p className="graph-panel__summary">{concept.description}</p>

      <p className="graph-panel__stats">
        <strong>{concept.context.connections}</strong> {plural(concept.context.connections, "relação", "relações")} ·{" "}
        <strong>{concept.context.crossAreaConnections}</strong> entre áreas
      </p>

      {neighbors.length > 0 && (
        <ul className="chip-list graph-panel__group">
          {shownNeighbors.map((item) => (
            <li key={item.id}>
              <Link
                to={paths.graph(item.id)}
                className="chip"
                title={`${item.title} · ${item.area.title}`}
              >
                <span
                  className="status-dot"
                  style={{ background: getAreaHue(item.area.id) }}
                  aria-hidden="true"
                />
                <span className="chip__label">{item.title}</span>
              </Link>
            </li>
          ))}

          {hiddenNeighbors > 0 && (
            <li className="chip graph-panel__more">+{hiddenNeighbors}</li>
          )}
        </ul>
      )}

      <div className="graph-panel__actions">
        <Button
          to={paths.concept(concept.id)}
          variant="primary"
          size="sm"
          subtle
        >
          Abrir
        </Button>

        <Button
          to={paths.knowledgeArea(concept.area.id)}
          variant="neutral"
          size="sm"
          subtle
        >
          Área
        </Button>
      </div>
    </div>
  );
}
