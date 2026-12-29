import { Activity, Check, Copy, ShieldAlert, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import GlossaryHighlighter from "../../../components/glossary/GlossaryHighlighter";
import Button from "../../../components/ui/Button";
import {
  INCIDENT_SEVERITY_INFO,
  incidentModuleLabel,
  incidentServiceLabel,
  type IncidentScenario,
} from "../../../services/incidentLabService";
import { formatIncidentLevel, SEVERITY_META } from "./incidentLabUi";

interface IncidentTelemetryStripProps {
  scenario: IncidentScenario;
  isResolved: boolean;
  isWrong: boolean;
  copiedPrompt: boolean;
  copyError: string;
  onCopyPrompt: () => void;
}

export default function IncidentTelemetryStrip({
  scenario,
  isResolved,
  isWrong,
  copiedPrompt,
  copyError,
  onCopyPrompt,
}: IncidentTelemetryStripProps) {
  const severityMeta = SEVERITY_META[scenario.severity];

  return (
    <header className="incident-telemetry">
      <div className="incident-telemetry__strip">
        <div className="incident-telemetry__badges">
          <span className="incident-ticket-tag">
            <Terminal size={13} strokeWidth={2} aria-hidden="true" />
            Chamado {scenario.ticketNumber}
          </span>
          <span
            className={`incident-severity ${severityMeta.badgeClass}`}
            aria-label={INCIDENT_SEVERITY_INFO[scenario.severity].accessibleLabel}
            title={INCIDENT_SEVERITY_INFO[scenario.severity].description}
          >
            {INCIDENT_SEVERITY_INFO[scenario.severity].label}
          </span>
          <span className="incident-level">{formatIncidentLevel(scenario.level)}</span>
          <span className="lesson-challenge__branch-badge">
            Serviço: {incidentServiceLabel(scenario.serviceName)}
          </span>
          <span className="incident-telemetry__module">
            Módulo: {incidentModuleLabel(scenario.relatedPlaybookModule)}
          </span>
        </div>

        <span
          className={`incident-status-pill ${
            isResolved
              ? "incident-status-pill--resolved"
              : isWrong
                ? "incident-status-pill--wrong"
                : "incident-status-pill--active"
          }`}
        >
          {isResolved ? (
            <>
              <ShieldCheck size={14} strokeWidth={2.1} aria-hidden="true" />
              Mitigado
            </>
          ) : isWrong ? (
            <>
              <ShieldAlert size={14} strokeWidth={2.1} aria-hidden="true" />
              Hipótese descartada
            </>
          ) : (
            <>
              <Activity size={14} strokeWidth={2.1} aria-hidden="true" />
              Em investigação
            </>
          )}
        </span>
      </div>

      <div className="incident-telemetry__head-row">
        <div className="incident-telemetry__headline">
          <h2 id="incident-active-title" className="card-title">
            {scenario.title}
          </h2>
          <p className="incident-workspace__context">
            <GlossaryHighlighter text={scenario.simpleContext} />
          </p>
        </div>

        <div className="incident-telemetry__ai-action">
          <Button
            type="button"
            variant={copiedPrompt ? "primary" : "neutral"}
            size="sm"
            onClick={onCopyPrompt}
            title="Copia o contexto e stack trace estruturados para estudo assistido"
          >
            {copiedPrompt ? (
              <>
                <Check size={14} aria-hidden="true" />
                Prompt copiado!
              </>
            ) : (
              <>
                <Sparkles size={14} aria-hidden="true" />
                <Copy size={13} aria-hidden="true" />
                Prompt para IA
              </>
            )}
          </Button>
        </div>
      </div>

      {copyError ? (
        <p className="incident-copy-error" role="alert">
          {copyError}
        </p>
      ) : null}
    </header>
  );
}
