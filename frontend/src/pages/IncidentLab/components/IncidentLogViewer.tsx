import { AlertTriangle } from "lucide-react";
import AccessibleCodeBlock from "../../../components/code/AccessibleCodeBlock";
import {
  incidentServiceLabel,
  type IncidentScenario,
} from "../../../services/incidentLabService";

interface IncidentLogViewerProps {
  scenario: IncidentScenario;
  logLines: readonly string[];
  revealCulprit: boolean;
}

export default function IncidentLogViewer({
  scenario,
  logLines,
  revealCulprit,
}: IncidentLogViewerProps) {
  return (
    <section
      className="lesson-challenge__code-window incident-log-window"
      aria-label={`Stack trace do chamado ${scenario.ticketNumber}`}
    >
      <div className="lesson-challenge__code-topbar">
        <div className="lesson-challenge__window-dots" aria-hidden="true">
          <span className="dot dot--red" />
          <span className="dot dot--yellow" />
          <span className="dot dot--green" />
        </div>
        <span className="lesson-challenge__file-path">
          Log do serviço · {incidentServiceLabel(scenario.serviceName)}
        </span>
        <span className="lesson-challenge__lang-tag">Stack Trace · JVM</span>
      </div>

      <AccessibleCodeBlock
        codeText={logLines.join("\n")}
        label={`Log de erro do chamado ${scenario.ticketNumber}`}
      >
        <div
          className="incident-log-lines"
          role="region"
          aria-label={`Linhas do log de erro do chamado ${scenario.ticketNumber}`}
          tabIndex={0}
        >
          {logLines.map((line, idx) => {
            const isCulprit = revealCulprit && line.includes(scenario.culpritLineFragment);
            return (
              <div
                key={`${scenario.id}-log-${idx + 1}`}
                className={`incident-log-line${
                  isCulprit ? " incident-log-line--culprit" : ""
                }`}
              >
                <span className="incident-log-line__num" aria-hidden="true">
                  {idx + 1}
                </span>
                <code className="incident-log-line__text">{line}</code>
                {isCulprit ? (
                  <span className="incident-log-line__badge">
                    <AlertTriangle size={11} aria-hidden="true" />
                    Linha Causadora
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </AccessibleCodeBlock>
    </section>
  );
}
