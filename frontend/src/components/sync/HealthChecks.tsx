import type { CheckLevel, HealthCheck } from "../../platform/sync/syncHealth";
import { formatDelay } from "../../platform/sync/format";
import type { SyncProbe } from "../../platform/sync/syncCenterService";
import Card from "../ui/Card";
import { checkLabels, connectionLabels } from "./syncText";

const TONES: Record<CheckLevel, "ok" | "warn" | "bad" | "idle"> = {
  ok: "ok",
  warning: "warn",
  critical: "bad",
  unknown: "idle",
  off: "idle",
};

function describe(check: HealthCheck, probe: SyncProbe | null): string {
  if (check.level === "off") {
    return "Desligado";
  }

  switch (check.id) {
    case "bridge":
      return probe ? connectionLabels[probe.bridge] : "Verificando…";
    case "database":
      return probe ? connectionLabels[probe.database] : "Verificando…";
    case "pending":
      return check.value === null ? "Não verificável" : String(check.value);
    case "signature":
      return check.level === "unknown" ? "Não verificável" : check.level === "ok" ? "Nenhuma" : "Divergente";
    case "delay":
      return check.level === "unknown"
        ? "Não verificável"
        : check.value === null
          ? check.level === "ok"
            ? "Sem atraso"
            : "Nunca sincronizou"
          : formatDelay(check.value);
  }
}

// Each indicator of synchronization health, with its own state.
export default function HealthChecks({
  checks,
  probe,
}: {
  checks: HealthCheck[];
  probe: SyncProbe | null;
}) {
  return (
    <Card>
      <h3 className="card-title">Indicadores de saúde</h3>

      <ul className="sync-checks">
        {checks.map((check) => (
          <li key={check.id} className="sync-check" data-tone={TONES[check.level]}>
            <span className="sync-check__dot" aria-hidden="true" />
            <span className="sync-check__label">{checkLabels[check.id]}</span>
            <strong className="sync-check__value">{describe(check, probe)}</strong>
          </li>
        ))}
      </ul>
    </Card>
  );
}
