import { Activity, CheckCircle2, Flame, Siren } from "lucide-react";
import Button from "../../../components/ui/Button";
import ProgressBar from "../../../components/ui/ProgressBar";
import type { IncidentScenario } from "../../../services/incidentLabService";

interface IncidentCommandBarProps {
  today: string;
  dailyScenario: IncidentScenario;
  dailyResolved: boolean;
  streak: number;
  resolvedCount: number;
  totalScenarios: number;
  resolvedPercent: number;
  dailyError: string;
  onLoadDailyScenario: () => void;
}

export default function IncidentCommandBar({
  today,
  dailyScenario,
  dailyResolved,
  streak,
  resolvedCount,
  totalScenarios,
  resolvedPercent,
  dailyError,
  onLoadDailyScenario,
}: IncidentCommandBarProps) {
  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(`${today}T12:00:00-03:00`));

  return (
    <header className="incident-command-bar">
      <div className="incident-command-bar__main">
        <div className="incident-command-bar__title-block">
          <span className="incident-command-bar__eyebrow">
            <Siren size={14} aria-hidden="true" />
            War Room Lab · Observabilidade &amp; Sustentação N3
          </span>
          <h1 className="page-title">Simulador de Incidentes em Produção</h1>
          <p className="incident-command-bar__subtitle">
            Inspecione telemetria HTTP e stack trace real, formule sua hipótese sem spoilers e destrave o hotfix e post-mortem.
          </p>
        </div>

        <div className="incident-command-bar__metrics">
          <div className="incident-command-bar__progress">
            <div className="incident-command-bar__progress-top">
              <span className="incident-command-bar__progress-badge">
                <Activity size={15} strokeWidth={2} aria-hidden="true" />
                {resolvedCount} / {totalScenarios} mitigados
              </span>
              <span className="incident-command-bar__progress-pct">{resolvedPercent}%</span>
            </div>
            <ProgressBar
              value={resolvedPercent}
              label={`Incidentes resolvidos: ${resolvedCount} de ${totalScenarios}`}
            />
          </div>
        </div>
      </div>

      <div className="incident-command-bar__daily">
        <div className="incident-command-bar__daily-info">
          <span className="daily-incident__badge">
            <Siren size={13} aria-hidden="true" />
            Chamado do Dia ({formattedDate})
          </span>
          <strong className="incident-command-bar__daily-ticket">
            {dailyScenario.ticketNumber} · {dailyScenario.title}
          </strong>
          <span className="incident-command-bar__streak">
            <Flame size={14} aria-hidden="true" />
            Sequência: {streak} {streak === 1 ? "dia" : "dias"}
          </span>
          <span
            className={`incident-command-bar__daily-state ${
              dailyResolved
                ? "incident-command-bar__daily-state--done"
                : "incident-command-bar__daily-state--pending"
            }`}
          >
            {dailyResolved ? (
              <>
                <CheckCircle2 size={13} aria-hidden="true" />
                Mitigado hoje
              </>
            ) : (
              "Pendente hoje"
            )}
          </span>
        </div>

        <Button type="button" variant="primary" size="sm" onClick={onLoadDailyScenario}>
          <Siren size={15} aria-hidden="true" />
          Chamado de Hoje
        </Button>
      </div>

      {dailyError ? (
        <p className="daily-incident__error" role="alert">
          {dailyError}
        </p>
      ) : null}
    </header>
  );
}
