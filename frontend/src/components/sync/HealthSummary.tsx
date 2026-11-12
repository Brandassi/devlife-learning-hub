import { RefreshCw } from "lucide-react";
import type { SyncHealth } from "../../platform/sync/syncHealth";
import Button from "../ui/Button";
import { healthLeads, healthTitles, reasonTexts } from "./syncText";

// The answer to "is synchronization healthy?" at a glance: one level, in words
// and colour, and what needs attention when it is not everything.
export default function HealthSummary({
  health,
  checkedAgo,
  probing,
  onCheck,
}: {
  health: SyncHealth;
  checkedAgo: string | null;
  probing: boolean;
  onCheck: () => void;
}) {
  return (
    <section className="sync-health" data-level={health.level} aria-label="Resumo da saúde da sincronização">
      <div className="sync-health__head">
        <span className="sync-health__dot" aria-hidden="true" />

        <div className="sync-health__text">
          <h2 className="sync-health__title" role="status">
            {healthTitles[health.level]}
          </h2>
          <p className="sync-health__lead">{healthLeads[health.level]}</p>
        </div>

        <div className="sync-health__check">
          <Button variant="neutral" size="sm" disabled={probing} onClick={onCheck}>
            <RefreshCw size={14} strokeWidth={1.9} aria-hidden="true" />
            {probing ? "Verificando…" : "Verificar agora"}
          </Button>
          {checkedAgo !== null && <span className="stat__hint">verificado {checkedAgo}</span>}
        </div>
      </div>

      {health.reasons.length > 0 && (
        <ul className="sync-health__reasons">
          {health.reasons.map((reason) => (
            <li key={reason.code} data-level={reason.level}>
              {reasonTexts[reason.code]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
