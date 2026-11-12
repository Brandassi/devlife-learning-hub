import { useState } from "react";
import { formatClock } from "../../platform/sync/format";
import type { SyncAuditEntry } from "../../platform/sync/syncHistory";
import Card from "../ui/Card";
import { operationLabels, outcomeLabels, triggerLabels } from "./syncText";

const SHORT = 8;
const LONG = 40;

// The latest synchronizations, newest first: when, what, how many records, and
// whether it worked.
export default function HistoryTable({
  history,
  nowMs,
}: {
  history: readonly SyncAuditEntry[];
  nowMs: number;
}) {
  const [all, setAll] = useState(false);
  const newest = [...history].reverse();
  const shown = newest.slice(0, all ? LONG : SHORT);

  return (
    <Card>
      <h3 className="card-title">Histórico de sincronização</h3>

      {history.length === 0 ? (
        <p className="study-section__empty sync-empty">
          Nenhuma sincronização foi registrada neste navegador ainda. Ela aparece aqui assim que
          o DevLife enviar ou receber dados do MySQL.
        </p>
      ) : (
        <>
          <div className="sync-history__scroll">
            <table className="backup-table sync-history">
              <thead>
                <tr>
                  <th scope="col">Horário</th>
                  <th scope="col">Operação</th>
                  <th scope="col">Registros</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatClock(entry.at, nowMs)}</td>
                    <td>
                      {operationLabels[entry.operation]}
                      <span className="sync-history__trigger">
                        {triggerLabels[entry.trigger]}
                        {entry.resolution === "keep-local" && " · manteve o navegador"}
                        {entry.resolution === "keep-remote" && " · manteve o MySQL"}
                      </span>
                    </td>
                    <td>
                      {entry.records} {entry.records === 1 ? "registro" : "registros"}
                    </td>
                    <td>
                      <span className="sync-outcome" data-outcome={entry.outcome}>
                        {outcomeLabels[entry.outcome]}
                      </span>
                      {entry.detail && <span className="sync-history__trigger">{entry.detail}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {newest.length > SHORT && (
            <button type="button" className="sync-history__more" onClick={() => setAll((value) => !value)}>
              {all ? "Mostrar menos" : `Mostrar mais (${Math.min(newest.length, LONG) - SHORT})`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
