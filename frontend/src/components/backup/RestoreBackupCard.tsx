import { TriangleAlert, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ParsedBackup } from "../../persistence/backupValidation";
import {
  clearRestoreResult,
  getCurrentSummary,
  peekRestoreResult,
  readBackupFile,
  restoreBackup,
} from "../../persistence/backupService";
import { StorageError, toStorageError } from "../../persistence/errors";
import { describeStorageError } from "../../persistence/storageMessages";
import type { BackupSummary } from "../../persistence/schema";
import Button from "../ui/Button";
import Card from "../ui/Card";
import BackupSummaryTable from "./BackupSummaryTable";

const SECTION_LABELS: Record<string, string> = {
  progress: "progresso",
  timeline: "linha do tempo",
  reviews: "revisões",
  practice: "exercícios",
  mastery: "maestria",
  xp: "XP",
  notes: "anotações",
};

function ErrorNotice({ error }: { error: StorageError }) {
  const message = describeStorageError(error.code);

  return (
    <div className="backup-feedback backup-feedback--error" role="alert">
      <strong>{message.title}</strong>
      <p>{error.message}</p>
      <p className="backup-feedback__hint">{message.hint}</p>
    </div>
  );
}

// Imports a backup file: it is checked, shown next to the current data, and
// only replaces anything after the learner confirms.
export default function RestoreBackupCard() {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [current, setCurrent] = useState<BackupSummary | null>(null);
  const [error, setError] = useState<StorageError | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [saveCopy, setSaveCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [previous] = useState(peekRestoreResult);

  // The page reloads after a restore: its outcome is shown once.
  useEffect(() => {
    if (previous !== null) {
      clearRestoreResult();
    }
  }, [previous]);

  async function choose(file: File | undefined) {
    setParsed(null);
    setError(null);
    setConfirmed(false);

    if (!file) {
      setFileName(null);

      return;
    }

    setFileName(file.name);

    try {
      const [backup, now] = await Promise.all([readBackupFile(file), getCurrentSummary()]);

      setParsed(backup);
      setCurrent(now);
    } catch (failure) {
      setError(toStorageError(failure));
    }
  }

  function cancel() {
    setParsed(null);
    setError(null);
    setConfirmed(false);
    setFileName(null);

    if (input.current) {
      input.current.value = "";
    }
  }

  async function restore() {
    if (!parsed || !confirmed) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await restoreBackup(parsed, { saveCopy });
    } catch (failure) {
      setError(toStorageError(failure));
      setBusy(false);
    }
  }

  return (
    <Card>
      <h3 className="card-title">Restaurar backup</h3>

      <p className="backup-lead">
        Escolha um arquivo <code>devlife-backup-AAAA-MM-DD.json</code>. Antes de qualquer coisa ele
        é validado e comparado com os seus dados atuais.
      </p>

      {previous !== null && (
        <div
          className={`backup-feedback backup-feedback--${previous.remoteError ? "warning" : "success"}`}
          role="status"
        >
          <strong>Backup restaurado.</strong>
          <p>
            {previous.summary.conceptsCompleted} conceitos concluídos,{" "}
            {previous.summary.exerciseRecords} exercícios e {previous.summary.reviewRecords}{" "}
            revisões estão de volta.
            {previous.copyFileName && <> Uma cópia dos dados anteriores foi salva em {previous.copyFileName}.</>}
          </p>
          {previous.remoteError && (
            <p className="backup-feedback__hint">
              O MySQL não foi atualizado ({previous.remoteError.message}). Os dados estão no
              navegador e serão enviados na próxima sincronização.
            </p>
          )}
        </div>
      )}

      <div className="backup-actions">
        <input
          ref={input}
          id={inputId}
          className="backup-file"
          type="file"
          accept="application/json,.json"
          onChange={(event) => void choose(event.target.files?.[0])}
          disabled={busy}
        />
        <label htmlFor={inputId} className="btn btn--neutral">
          <Upload size={16} strokeWidth={1.8} aria-hidden="true" />
          Escolher arquivo
        </label>
        <span className="backup-file-name">{fileName ?? "Nenhum arquivo escolhido"}</span>
      </div>

      {error && <ErrorNotice error={error} />}

      {parsed && current && (
        <>
          <h4 className="backup-subtitle">O que será restaurado</h4>

          <BackupSummaryTable summary={parsed.summary} current={current} />

          <p className="backup-note">
            Backup criado em{" "}
            {new Date(parsed.backup.createdAt).toLocaleString("pt-BR", {
              dateStyle: "long",
              timeStyle: "short",
            })}
            .
          </p>

          {parsed.dropped.length > 0 && (
            <div className="backup-feedback backup-feedback--warning" role="status">
              <strong>
                <TriangleAlert size={15} strokeWidth={1.8} aria-hidden="true" /> Alguns registros
                não serão restaurados
              </strong>
              <ul>
                {parsed.dropped.map(({ section, invalid, unknown }) => (
                  <li key={section}>
                    {SECTION_LABELS[section] ?? section}:{" "}
                    {[
                      invalid > 0 && `${invalid} inválido${invalid === 1 ? "" : "s"}`,
                      unknown > 0 &&
                        `${unknown} de conceito${unknown === 1 ? "" : "s"} ou exercício${unknown === 1 ? "" : "s"} que não existe${unknown === 1 ? "" : "m"} mais`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {parsed.missingOptional.length > 0 && (
            <p className="backup-note">
              {[
                parsed.missingOptional.includes("notes") &&
                  "O arquivo não tem anotações: as atuais serão mantidas.",
                parsed.missingOptional.includes("xp") &&
                  "O arquivo não tem XP: ele será recalculado a partir dos exercícios.",
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}

          <div className="backup-confirm">
            <label className="backup-check">
              <input
                type="checkbox"
                checked={saveCopy}
                onChange={(event) => setSaveCopy(event.target.checked)}
                disabled={busy}
              />
              Baixar uma cópia dos dados atuais antes de restaurar
            </label>

            <label className="backup-check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                disabled={busy}
              />
              Entendo que isto substitui o progresso atual. Fechei as outras abas do DevLife.
            </label>
          </div>

          <div className="backup-actions">
            <Button variant="danger" disabled={!confirmed || busy} onClick={() => void restore()}>
              {busy ? "Restaurando…" : "Restaurar e substituir"}
            </Button>
            <Button variant="neutral" disabled={busy} onClick={cancel}>
              Cancelar
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
