import { Download } from "lucide-react";
import { useCallback, useState } from "react";
import { useAsyncData } from "../../hooks/useAsyncData";
import { describeStorageError } from "../../persistence/storageMessages";
import { downloadBackup, getCurrentSummary } from "../../persistence/backupService";
import { toStorageError } from "../../persistence/errors";
import type { BackupSummary } from "../../persistence/schema";
import Button from "../ui/Button";
import Card from "../ui/Card";
import BackupSummaryTable from "./BackupSummaryTable";

// Saves what the learner produced as devlife-backup-YYYY-MM-DD.json.
export default function ExportBackupCard() {
  const current = useAsyncData(getCurrentSummary);
  const [saved, setSaved] = useState<{ fileName: string; summary: BackupSummary } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const exportBackup = useCallback(async () => {
    setFailure(null);

    try {
      setSaved(await downloadBackup());
    } catch (error) {
      setFailure(describeStorageError(toStorageError(error).code).title);
    }
  }, []);

  return (
    <Card>
      <h3 className="card-title">Exportar backup</h3>

      <p className="backup-lead">
        Gera um arquivo com o seu progresso, a linha do tempo, as revisões, os exercícios, o XP,
        a maestria e as anotações. Conteúdo que o DevLife regenera sozinho (conceitos, grafo,
        recursos, vídeos) não entra.
      </p>

      {current.data && <BackupSummaryTable summary={current.data} summaryLabel="Seus dados" />}

      <div className="backup-actions">
        <Button variant="primary" onClick={() => void exportBackup()}>
          <Download size={16} strokeWidth={1.8} aria-hidden="true" />
          Exportar backup
        </Button>
      </div>

      {saved && (
        <p className="backup-feedback backup-feedback--success" role="status">
          Backup salvo: <strong>{saved.fileName}</strong>
        </p>
      )}

      {failure && (
        <p className="backup-feedback backup-feedback--error" role="alert">
          {failure}
        </p>
      )}
    </Card>
  );
}
