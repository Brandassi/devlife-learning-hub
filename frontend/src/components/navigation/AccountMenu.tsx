import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  CloudOff,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ChangePasswordModal from "../auth/ChangePasswordModal";
import Button from "../ui/Button";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useAuth } from "../../hooks/useAuth";
import { persistenceConfig } from "../../persistence/config";
import { signOut } from "../../platform/auth/sessionService";
import { fullName } from "../../platform/identity/identity";
import { describeStorageError } from "../../persistence/storageMessages";
import { toStorageError } from "../../persistence/errors";
import {
  clearRestoreResult,
  downloadBackup,
  getCurrentSummary,
  peekRestoreResult,
  readBackupFile,
  restoreBackup,
  subscribeToBackupRestore,
} from "../../persistence/backupService";
import { formatBackupSummary } from "../../persistence/backupValidation";
import type { ParsedBackup } from "../../persistence/backupValidation";
import type { BackupSummary } from "../../persistence/schema";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { getActiveCourse, subscribeActiveCourse } from "../../services/courseService";
import { subscribeToPractice } from "../../services/practiceService";
import { subscribeToProgress } from "../../services/progressService";
import { subscribeToReview } from "../../services/reviewService";
import { roleLabels } from "../platform/permissionLabels";

function summaryText(summary: BackupSummary): string {
  return formatBackupSummary(summary);
}

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export default function AccountMenu() {
  const { session, mode } = useAuth();
  const [activeCourseTitle, setActiveCourseTitle] = useState(() => getActiveCourse().title);
  const [backupOpen, setBackupOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState("");
  const [parsedBackup, setParsedBackup] = useState<ParsedBackup | null>(null);
  const [currentSummary, setCurrentSummary] = useState<BackupSummary | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const backupDialogRef = useRef<HTMLDivElement>(null);
  const syncStatus = useSyncStatus();

  function closeBackupDialog() {
    if (backupBusy) return;
    setBackupOpen(false);
    setParsedBackup(null);
    setConfirmRestore(false);
    setBackupError(null);
  }

  useDialogFocus(backupDialogRef, closeBackupDialog, backupOpen);

  useEffect(() => {
    return subscribeActiveCourse(() => {
      setActiveCourseTitle(getActiveCourse().title);
    });
  }, []);

  useEffect(() => {
    return subscribeToBackupRestore((summary) => {
      setCurrentSummary(summary);
    });
  }, []);

  useEffect(() => {
    if (!backupOpen) return undefined;
    let active = true;
    const refreshSummary = () => {
      void getCurrentSummary()
        .then((summary) => {
          if (active) setCurrentSummary(summary);
        })
        .catch(() => undefined);
    };
    const stopProgress = subscribeToProgress(refreshSummary);
    const stopReview = subscribeToReview(refreshSummary);
    const stopPractice = subscribeToPractice(refreshSummary);
    return () => {
      active = false;
      stopProgress();
      stopReview();
      stopPractice();
    };
  }, [backupOpen]);

  useEffect(() => {
    const restored = peekRestoreResult();
    if (!restored) return undefined;

    const timer = window.setTimeout(() => {
      setCurrentSummary(restored.summary);
      setBackupStatus(
        restored.remoteError
          ? `Backup aplicado neste dispositivo (${summaryText(restored.summary)}). A sincronização remota ficou pendente e será tentada novamente quando a conexão estiver disponível.`
          : `Backup restaurado com sucesso (${summaryText(restored.summary)})${restored.copyFileName ? `; cópia anterior salva como ${restored.copyFileName}` : ""}.`,
      );
      clearRestoreResult();
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const user = session.user;

  if (user === null || mode === null) {
    return null;
  }

  async function openBackupDialog() {
    setBackupOpen(true);
    setBackupError(null);
    setBackupStatus("");
    setParsedBackup(null);
    setConfirmRestore(false);
    try {
      setCurrentSummary(await getCurrentSummary());
    } catch (error) {
      console.error("[devlife] Não foi possível consultar os dados locais para backup:", error);
      setBackupError("Não foi possível consultar seus dados locais. O backup continua disponível, mas não será possível mostrar o resumo atual.");
    }
  }

  async function exportBackup() {
    setBackupBusy(true);
    setBackupError(null);
    setBackupStatus("");
    try {
      const result = await downloadBackup();
      setBackupStatus(`Backup exportado: ${result.fileName}. ${summaryText(result.summary)}.`);
    } catch (error) {
      console.error("[devlife] Falha ao exportar backup:", error);
      setBackupError("Não foi possível exportar o backup. Verifique o espaço e as permissões do navegador e tente novamente.");
    } finally {
      setBackupBusy(false);
    }
  }

  async function selectBackup(file: File | undefined) {
    setParsedBackup(null);
    setConfirmRestore(false);
    setBackupError(null);
    setBackupStatus("");
    if (!file) return;

    try {
      setParsedBackup(await readBackupFile(file));
    } catch (error) {
      const problem = toStorageError(error);
      const message = describeStorageError(problem.code);
      setBackupError(`${message.title}: ${message.hint}`);
    }
  }

  async function confirmBackupRestore() {
    if (!parsedBackup || backupBusy) return;
    setBackupBusy(true);
    setBackupError(null);
    setBackupStatus("Restaurando o backup. Seus dados atuais serão substituídos após salvar uma cópia de segurança.");
    try {
      await restoreBackup(parsedBackup, { saveCopy: true });
    } catch (error) {
      console.error("[devlife] Falha ao restaurar backup:", error);
      const problem = toStorageError(error);
      const message = describeStorageError(problem.code);
      setBackupError(`${message.title}: ${message.hint}`);
      setBackupStatus("");
      setBackupBusy(false);
    }
  }

  const syncLabel: Record<typeof syncStatus.state, string> = {
    local: "Dados salvos neste dispositivo",
    connecting: "Conectando sincronização…",
    synced: "Sincronizado",
    syncing: "Sincronizando…",
    pending: "Alterações aguardando sincronização",
    offline: "Sem conexão — alterações salvas neste dispositivo",
    conflict: "Há conflitos aguardando sua decisão",
    error: "A sincronização encontrou um erro",
  };

  const syncDescription =
    syncStatus.state === "error"
      ? `${syncStatus.error?.title ?? syncLabel.error}. ${syncStatus.error?.hint ?? "A sincronização automática foi pausada após várias tentativas; será retomada ao voltar a ficar online."}`
      : syncLabel[syncStatus.state];
  const SyncIcon =
    syncStatus.state === "synced"
      ? CheckCircle2
      : syncStatus.state === "offline"
        ? CloudOff
        : syncStatus.state === "error" || syncStatus.state === "conflict"
          ? AlertTriangle
          : syncStatus.state === "pending"
            ? Clock3
            : RefreshCw;

  return (
    <div className="account" data-mode={mode}>
      {syncStatus.mode !== "local" && (
        <p
          className={`account__sync-status account__sync-status--${syncStatus.state}`}
          role={syncStatus.state === "error" ? "alert" : "status"}
          aria-live={syncStatus.state === "error" ? "assertive" : "polite"}
          aria-label={syncDescription}
          title={syncDescription}
        >
          <SyncIcon size={14} strokeWidth={1.8} className="account__sync-icon" aria-hidden="true" />
          <span className="account__sync-text">{syncDescription}</span>
        </p>
      )}
      {!backupOpen && backupStatus && (
        <p className="account__backup-status" role="status" aria-live="polite" title={backupStatus}>
          {backupStatus}
        </p>
      )}
      <div className="account__row">
        <span className="account__avatar" aria-hidden="true">
          {initials(user.firstName, user.lastName)}
        </span>

        <div className="account__who">
          <span className="account__name" title={fullName(user)}>
            {fullName(user)}
          </span>
          <span className="account__role" title={activeCourseTitle}>
            {roleLabels[session.role]} · {activeCourseTitle}
          </span>
        </div>

        <button type="button" className="account__signout" onClick={() => void signOut()} aria-label="Sair" title="Sair">
          <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      {(persistenceConfig.mode === "firebase" || persistenceConfig.mode === "local") && (
        <Button
          type="button"
          variant="neutral"
          size="sm"
          className="account__backup-button account__password-button"
          aria-label="Alterar senha"
          title="Alterar senha"
          onClick={() => setChangePasswordOpen(true)}
        >
          <KeyRound size={15} aria-hidden="true" />
          <span className="account__backup-label">Alterar senha</span>
        </Button>
      )}
      <Button
        type="button"
        variant="neutral"
        size="sm"
        className="account__backup-button"
        aria-label="Backup dos meus dados"
        title="Backup dos meus dados"
        onClick={() => void openBackupDialog()}
      >
        <Download size={15} aria-hidden="true" />
        <span className="account__backup-label">Backup dos meus dados</span>
      </Button>

      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />

      {backupOpen && (
        <div className="course-modal-overlay" role="presentation">
          <div className="course-modal-backdrop" aria-hidden="true" onClick={closeBackupDialog} />
          <section
            ref={backupDialogRef}
            className="course-modal backup-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-backup-title"
            tabIndex={-1}
          >
            <header className="course-modal__header">
              <div>
                <span className="eyebrow">Seus dados de aprendizagem</span>
                <h2 id="account-backup-title" className="course-modal__title">Backup e restauração</h2>
              </div>
              <button type="button" className="course-modal__close" onClick={closeBackupDialog} aria-label="Fechar" disabled={backupBusy}>
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            <div className="backup-dialog__body">
              <p>O backup contém seu progresso, revisões, exercícios e anotações. Restaurar substitui os dados atuais deste usuário; antes, uma cópia de segurança será baixada.</p>
              {currentSummary && (
                <p className="backup-dialog__summary">
                  <strong>Dados atuais:</strong> {summaryText(currentSummary)}.
                </p>
              )}
              <Button type="button" variant="primary" onClick={() => void exportBackup()} disabled={backupBusy}>
                <Download size={16} aria-hidden="true" />
                {backupBusy ? "Preparando…" : "Exportar backup JSON"}
              </Button>

              <div className="backup-dialog__import">
                <label className="field__label" htmlFor="account-backup-file">Selecionar backup JSON para validar</label>
                <input
                  id="account-backup-file"
                  className="backup-dialog__file"
                  type="file"
                  accept=".json,application/json"
                  disabled={backupBusy}
                  onChange={(event) => {
                    void selectBackup(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </div>

              {parsedBackup && (
                <div className="backup-dialog__preview">
                  <p role="status" aria-live="polite">
                    <strong>Backup válido — versão {parsedBackup.backup.version}</strong>
                  </p>
                  <span>{summaryText(parsedBackup.summary)}.</span>
                  {parsedBackup.dropped.length > 0 && (
                    <span>Alguns registros inválidos ou de conteúdo removido serão ignorados ({parsedBackup.dropped.reduce((sum, item) => sum + item.invalid + item.unknown, 0)}).</span>
                  )}
                  {parsedBackup.missingOptional.includes("notes") && (
                    <span>Este arquivo não contém anotações; as anotações atuais serão preservadas.</span>
                  )}
                  {!confirmRestore ? (
                    <Button type="button" variant="warning" onClick={() => setConfirmRestore(true)} disabled={backupBusy}>
                      <Upload size={16} aria-hidden="true" />
                      Continuar para substituir dados
                    </Button>
                  ) : (
                    <div className="backup-dialog__confirm" aria-labelledby="backup-restore-confirm-title">
                      <strong id="backup-restore-confirm-title">Confirme a substituição</strong>
                      <p role="alert">Esta ação substitui os dados locais atuais. A cópia de segurança anterior será baixada antes da restauração.</p>
                      <div className="backup-dialog__actions">
                        <Button type="button" variant="danger" onClick={() => void confirmBackupRestore()} disabled={backupBusy}>
                          {backupBusy ? "Restaurando…" : "Confirmar e restaurar backup"}
                        </Button>
                        <Button type="button" variant="neutral" onClick={() => setConfirmRestore(false)} disabled={backupBusy}>
                          Voltar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {backupError && <p className="auth-form__error" role="alert">{backupError}</p>}
              {backupStatus && <p className="backup-dialog__status" role="status" aria-live="polite">{backupStatus}</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
