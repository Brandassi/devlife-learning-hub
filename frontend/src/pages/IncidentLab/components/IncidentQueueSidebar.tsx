import { CheckCircle2, Flame, HelpCircle, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  INCIDENT_SEVERITY_INFO,
  incidentModuleLabel,
  incidentServiceLabel,
  type IncidentDifficultyFilter,
  type IncidentScenario,
  type StoredIncidentResolution,
} from "../../../services/incidentLabService";
import { formatIncidentLevel, SEVERITY_META } from "./incidentLabUi";

interface IncidentQueueSidebarProps {
  query: string;
  severityFilter: string;
  moduleFilter: string;
  difficultyFilter: IncidentDifficultyFilter;
  availableModules: readonly string[];
  filteredScenarios: readonly IncidentScenario[];
  resolutions: Record<string, StoredIncidentResolution>;
  activeScenarioId: string;
  selectedTicketId: string | null;
  onUpdateFilters: (updates: Record<string, string | null>) => void;
  onDifficultyChange: (filter: IncidentDifficultyFilter) => void;
  onSelectScenario: (scenario: IncidentScenario) => void;
}

export default function IncidentQueueSidebar({
  query,
  severityFilter,
  moduleFilter,
  difficultyFilter,
  availableModules,
  filteredScenarios,
  resolutions,
  activeScenarioId,
  selectedTicketId,
  onUpdateFilters,
  onDifficultyChange,
  onSelectScenario,
}: IncidentQueueSidebarProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const helpWrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (helpWrapRef.current && !helpWrapRef.current.contains(event.target as Node)) {
        setHelpOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [helpOpen]);

  const hasActiveFilter =
    difficultyFilter !== "ALL" || Boolean(query) || severityFilter !== "ALL" || moduleFilter !== "ALL";

  return (
    <aside className="incident-sidebar" aria-label="Catálogo de incidentes">
      <section className="incident-filter incident-filter--sidebar" aria-label="Filtrar chamados">
        <div className="incident-sidebar__search">
          <Search size={16} aria-hidden="true" />
          <label className="visually-hidden" htmlFor="incident-search">
            Buscar por palavra-chave
          </label>
          <input
            ref={searchRef}
            id="incident-search"
            type="search"
            value={query}
            onChange={(event) => onUpdateFilters({ q: event.target.value || null })}
            placeholder="Título, serviço ou ticket…"
          />
          {query ? (
            <button
              type="button"
              className="incident-sidebar__search-clear"
              aria-label="Limpar busca de chamados"
              onClick={() => {
                onUpdateFilters({ q: null });
                searchRef.current?.focus();
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="incident-sidebar__selects">
          <div className="incident-sidebar__field" ref={helpWrapRef}>
            <div className="incident-sidebar__label-row">
              <label htmlFor="incident-severity-filter">Severidade</label>
              <button
                type="button"
                className="incident-help-trigger"
                aria-expanded={helpOpen}
                aria-controls="incident-severity-help"
                aria-label="Entender prioridades P1, P2 e P3"
                title="Entender prioridades P1, P2 e P3"
                onClick={() => setHelpOpen((open) => !open)}
              >
                <HelpCircle size={14} aria-hidden="true" />
                <span>?</span>
              </button>
            </div>
            <select
              id="incident-severity-filter"
              className="incident-sidebar__input"
              value={severityFilter}
              aria-describedby={helpOpen ? "incident-severity-help" : undefined}
              onChange={(event) =>
                onUpdateFilters({ severidade: event.target.value === "ALL" ? null : event.target.value })
              }
            >
              <option value="ALL">Todas</option>
              {Object.keys(SEVERITY_META).map((severity) => (
                <option key={severity} value={severity}>
                  {INCIDENT_SEVERITY_INFO[severity as IncidentScenario["severity"]].label}
                </option>
              ))}
            </select>

            {helpOpen ? (
              <div id="incident-severity-help" className="incident-severity-popover" role="note">
                <strong>Níveis de severidade (SLA)</strong>
                <ul>
                  {Object.entries(INCIDENT_SEVERITY_INFO).map(([severity, info]) => (
                    <li key={severity}>
                      <strong>{info.label}:</strong> {info.description}.
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="incident-sidebar__field">
            <label htmlFor="incident-module-filter">Módulo</label>
            <select
              id="incident-module-filter"
              className="incident-sidebar__input"
              value={moduleFilter}
              onChange={(event) =>
                onUpdateFilters({ modulo: event.target.value === "ALL" ? null : event.target.value })
              }
            >
              <option value="ALL">Todos</option>
              {[...availableModules].sort().map((module) => (
                <option key={module} value={module}>
                  {incidentModuleLabel(module)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="incident-filter__controls" role="group" aria-label="Dificuldade">
          {(
            [
              ["TODAY", "Hoje"],
              ["ALL", "Todos"],
              ["BÁSICO", "Básicos"],
              ["AVANÇADO", "Avançados"],
            ] as const
          ).map(([filter, label]) => (
            <button
              key={filter}
              type="button"
              className={`incident-filter__button${
                difficultyFilter === filter ? " incident-filter__button--active" : ""
              }`}
              aria-pressed={difficultyFilter === filter}
              onClick={() => onDifficultyChange(filter)}
            >
              {label}
            </button>
          ))}
          {hasActiveFilter ? (
            <button
              type="button"
              className="incident-filter__clear"
              onClick={() =>
                onUpdateFilters({ nivel: null, q: null, severidade: null, modulo: null })
              }
            >
              Limpar Filtros
            </button>
          ) : null}
        </div>
      </section>

      <div className="incident-queue-header">
        <span className="incident-filter__label">
          Fila de Chamados ({filteredScenarios.length})
        </span>
      </div>

      <section aria-label="Fila de Chamados de Produção" className="incident-tickets-grid">
        {filteredScenarios.length === 0 ? (
          <p className="incident-queue-empty">Nenhum chamado corresponde aos filtros selecionados.</p>
        ) : null}
        {filteredScenarios.map((scenario) => {
          const isExplicitlySelected = selectedTicketId === scenario.id;
          const isDesktopPreview = selectedTicketId === null && activeScenarioId === scenario.id;
          const isTicketSolved = Boolean(resolutions[scenario.id]?.resolved);
          const meta = SEVERITY_META[scenario.severity];

          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => onSelectScenario(scenario)}
              className={`incident-ticket-btn${
                isExplicitlySelected ? " incident-ticket-btn--active" : ""
              }${isTicketSolved ? " incident-ticket-btn--solved" : ""}`}
              data-desktop-current={isDesktopPreview ? "true" : undefined}
              aria-pressed={isExplicitlySelected}
            >
              <div className="incident-ticket-btn__top">
                <span className="incident-ticket-btn__number">{scenario.ticketNumber}</span>
                <span
                  className={`incident-severity ${meta.badgeClass}`}
                  aria-label={INCIDENT_SEVERITY_INFO[scenario.severity].accessibleLabel}
                  title={INCIDENT_SEVERITY_INFO[scenario.severity].description}
                >
                  {INCIDENT_SEVERITY_INFO[scenario.severity].label}
                </span>
              </div>

              <strong className="incident-ticket-btn__title">{scenario.title}</strong>

              <div className="incident-ticket-btn__tags">
                <span className="incident-level">{formatIncidentLevel(scenario.level)}</span>
                <span className="incident-level">{incidentModuleLabel(scenario.relatedPlaybookModule)}</span>
              </div>

              <div className="incident-ticket-btn__footer">
                <span className="incident-ticket-btn__service">
                  {incidentServiceLabel(scenario.serviceName)}
                </span>
                <span
                  className={`incident-ticket-btn__status ${
                    isTicketSolved
                      ? "incident-ticket-btn__status--solved"
                      : "incident-ticket-btn__status--open"
                  }`}
                >
                  {isTicketSolved ? (
                    <>
                      <CheckCircle2 size={12} strokeWidth={2.2} aria-hidden="true" />
                      Mitigado
                    </>
                  ) : (
                    <>
                      <Flame size={12} strokeWidth={2} aria-hidden="true" />
                      Em Aberto
                    </>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </section>
    </aside>
  );
}
