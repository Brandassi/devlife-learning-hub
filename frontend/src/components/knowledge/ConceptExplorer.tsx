import { useState } from "react";
import { Link2 } from "lucide-react";
import { Link } from "react-router-dom";
import { countOf } from "../../i18n/ptBR";
import { paths } from "../../routes";
import type { ConceptInsight, KnowledgeInsights } from "../../types/Concept";
import StatusDot from "../ui/StatusDot";

type FilterId = "all" | "recent" | "cross" | "unconnected";

interface ConceptExplorerProps {
  insights: KnowledgeInsights;
}

function ConceptRow({ concept }: { concept: ConceptInsight }) {
  const crossArea = concept.connectedAreas.map((area) => area.title).join(", ");

  return (
    <li>
      <Link to={paths.concept(concept.id)} className="insight-list__item">
        <span style={{ minWidth: 0 }}>
          <span className="insight-list__title">
            <StatusDot status={concept.status} />
            <span style={{ fontWeight: 600, fontSize: "16px" }}>
              {concept.title}
            </span>
            <span className="insight-list__meta">{concept.area.title}</span>
          </span>

          <span
            className="insight-list__meta insight-list__summary"
          >
            {concept.description}
          </span>
        </span>

        <span className="insight-list__meta">
          <span
            className="insight-list__count"
            aria-label={countOf(concept.connections, "conexão", "conexões")}
          >
            <Link2 size={14} strokeWidth={1.6} aria-hidden="true" />
            {concept.connections}
          </span>
          {crossArea && (
            <span style={{ display: "block" }}>↔ {crossArea}</span>
          )}
        </span>
      </Link>
    </li>
  );
}

export default function ConceptExplorer({ insights }: ConceptExplorerProps) {
  const [filter, setFilter] = useState<FilterId>("all");

  const filters: {
    id: FilterId;
    label: string;
    items: ConceptInsight[];
    sortedBy: string;
    emptyMessage: string;
  }[] = [
    {
      id: "all",
      label: "Todos",
      items: insights.mostConnected,
      sortedBy: "Mais conectados",
      emptyMessage: "Nenhum conceito ainda.",
    },
    {
      id: "recent",
      label: "Adicionados recentemente",
      items: insights.recentlyAdded,
      sortedBy: "Mais recentes primeiro",
      emptyMessage: "Nenhum conceito adicionado ainda.",
    },
    {
      id: "cross",
      label: "Entre áreas",
      items: insights.crossArea,
      sortedBy: "Mais áreas ligadas",
      emptyMessage: "Nenhum conceito conecta áreas diferentes ainda.",
    },
    {
      id: "unconnected",
      label: "Sem conexões",
      items: insights.unconnected,
      sortedBy: "Mais conectados",
      emptyMessage: "Todo conceito tem ao menos uma relação.",
    },
  ];

  const active = filters.find((item) => item.id === filter) ?? filters[0];

  return (
    <section>
      <h2 className="section-title" style={{ marginBottom: "8px" }}>
        Conceitos
      </h2>

      <p className="stat__hint" style={{ marginBottom: "20px", fontSize: "14px" }}>
        {insights.totalConcepts} conceitos, {insights.totalRelations} relações,{" "}
        {insights.crossArea.length} ligando áreas.
      </p>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div className="chip-list" role="group" aria-label="Filtrar conceitos">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`chip${item.id === filter ? " chip--selected" : ""}`}
              aria-pressed={item.id === filter}
              onClick={() => setFilter(item.id)}
            >
              {item.label} {item.items.length}
            </button>
          ))}
        </div>

        <span className="insight-list__meta">{active.sortedBy}</span>
      </div>

      {active.items.length === 0 ? (
        <p className="stat__hint" style={{ marginTop: "16px", padding: "12px" }}>
          {active.emptyMessage}
        </p>
      ) : (
        <ul className="insight-list" style={{ margin: "16px 0 0" }}>
          {active.items.map((concept) => (
            <ConceptRow key={concept.id} concept={concept} />
          ))}
        </ul>
      )}
    </section>
  );
}
