import type { BackupSummary } from "../../persistence/schema";

const ROWS: { key: keyof BackupSummary; label: string }[] = [
  { key: "conceptsCompleted", label: "Conceitos concluídos" },
  { key: "reviewRecords", label: "Registros de revisão" },
  { key: "exerciseRecords", label: "Registros de exercícios" },
  { key: "timelineEntries", label: "Entradas da linha do tempo" },
  { key: "masteryRecords", label: "Registros de maestria" },
  { key: "xpAwards", label: "Prêmios de XP" },
  { key: "notes", label: "Anotações" },
];

// What a backup holds, row by row; with `current`, next to what the app has now.
export default function BackupSummaryTable({
  summary,
  current,
  summaryLabel = "No arquivo",
  currentLabel = "Agora",
}: {
  summary: BackupSummary;
  current?: BackupSummary;
  summaryLabel?: string;
  currentLabel?: string;
}) {
  return (
    <table className="backup-table">
      <thead>
        <tr>
          <th scope="col">Dados</th>
          <th scope="col">{summaryLabel}</th>
          {current && <th scope="col">{currentLabel}</th>}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(({ key, label }) => (
          <tr key={key}>
            <th scope="row">{label}</th>
            <td>{summary[key]}</td>
            {current && (
              <td className={current[key] !== summary[key] ? "backup-table__changed" : undefined}>
                {current[key]}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
