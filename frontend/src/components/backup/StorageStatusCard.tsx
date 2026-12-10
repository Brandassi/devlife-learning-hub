import { useState } from "react";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { persistenceConfig } from "../../persistence/config";
import {
  resolveConflict,
  syncNow,
  testConnection,
} from "../../persistence/syncService";
import type { SyncState } from "../../persistence/syncService";
import { describeStorageError } from "../../persistence/storageMessages";
import Button from "../ui/Button";
import Card from "../ui/Card";
import BackupSummaryTable from "./BackupSummaryTable";

const MODES = {
  local: {
    title: "Somente neste navegador",
    description:
      "Os dados ficam no armazenamento do navegador. É o modo padrão e não precisa de nada além da Devlife.",
  },
  mysql: {
    title: "MySQL",
    description:
      "O MySQL é o repositório oficial dos dados. O navegador guarda a cópia de trabalho e a Devlife avisa quando o banco está atrás.",
  },
  hybrid: {
    title: "Híbrido (navegador + MySQL)",
    description:
      "Cada alteração é gravada no navegador e no MySQL. Se o banco cair, o navegador continua com tudo e o banco recupera o atraso depois.",
  },
  firebase: {
    title: "Firebase (navegador + Cloud Firestore)",
    description:
      "Cada alteração é gravada no navegador e sincronizada com o Cloud Firestore da sua conta. Sem conexão, o navegador continua com tudo e a sincronização recupera o atraso depois.",
  },
} as const;

const STATES: Record<SyncState, { label: string; tone: "ok" | "warn" | "bad" | "idle" }> = {
  local: { label: "Local", tone: "idle" },
  connecting: { label: "Conectando…", tone: "idle" },
  synced: { label: "Sincronizado", tone: "ok" },
  syncing: { label: "Sincronizando…", tone: "idle" },
  pending: { label: "Alterações pendentes", tone: "warn" },
  offline: { label: "MySQL indisponível: usando o navegador", tone: "warn" },
  conflict: { label: "Conflito de dados", tone: "bad" },
  error: { label: "Erro no MySQL", tone: "bad" },
};

// Where the data is kept, whether MySQL is keeping up, and what to do when not.
export default function StorageStatusCard() {
  const status = useSyncStatus();
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [test, setTest] = useState<string | null>(null);
  const mode = MODES[status.mode];
  const state = STATES[status.state];
  const remote = status.mode !== "local";

  async function check() {
    setChecking(true);
    setTest(null);

    const health = await testConnection();

    setTest(
      health.status === "ok"
        ? "Conexão com o MySQL funcionando."
        : health.error
          ? describeStorageError(health.error.code).title
          : "O servidor está em modo local.",
    );
    setChecking(false);
  }

  async function sync() {
    setSyncing(true);
    await syncNow();
    setSyncing(false);
  }

  return (
    <Card>
      <h3 className="card-title">Onde seus dados ficam</h3>

      <p className="backup-mode">
        <strong>{mode.title}</strong>
        <code>storage.mode={status.mode}</code>
      </p>
      <p className="backup-lead">{mode.description}</p>

      <p className="backup-state">
        <span className={`backup-state__dot backup-state__dot--${state.tone}`} aria-hidden="true" />
        <span role="status">{state.label}</span>
        {remote && status.lastSyncedAt && (
          <span className="backup-state__time">
            · última sincronização{" "}
            {new Date(status.lastSyncedAt).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "medium",
            })}
          </span>
        )}
      </p>

      {persistenceConfig.warning && (
        <p className="backup-feedback backup-feedback--warning">{persistenceConfig.warning}</p>
      )}

      {status.error && (
        <div className="backup-feedback backup-feedback--error" role="alert">
          <strong>{status.error.title}</strong>
          <p className="backup-feedback__hint">{status.error.hint}</p>
          {status.error.detail && <code className="backup-detail">{status.error.code}: {status.error.detail}</code>}
        </div>
      )}

      {status.conflict && (
        <div className="backup-feedback backup-feedback--warning" role="alert">
          <strong>Os dados deste navegador e os do MySQL são diferentes</strong>
          <p>
            Ambos mudaram desde a última sincronização, então a Devlife não sobrescreveu nenhum
            deles. Escolha qual manter.
          </p>

          <BackupSummaryTable
            summary={status.conflict.local}
            current={status.conflict.remote}
            summaryLabel="Neste navegador"
            currentLabel="No MySQL"
          />

          <div className="backup-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (
                  window.confirm(
                    "Os dados do MySQL serão substituídos pelos deste navegador. Continuar?",
                  )
                ) {
                  void resolveConflict("local");
                }
              }}
            >
              Manter os dados do navegador
            </Button>
            <Button
              variant="neutral"
              onClick={() => {
                if (
                  window.confirm(
                    `Os dados deste navegador (${window.location.origin}) serão SUBSTITUÍDOS pelos do MySQL. Faça um backup antes. Continuar?`,
                  )
                ) {
                  void resolveConflict("remote");
                }
              }}
            >
              Usar os dados do MySQL
            </Button>
          </div>
        </div>
      )}

      {remote ? (
        <div className="backup-actions">
          <Button variant="neutral" disabled={checking} onClick={() => void check()}>
            {checking ? "Testando…" : "Testar conexão"}
          </Button>
          <Button
            variant="neutral"
            disabled={syncing || status.state === "conflict"}
            onClick={() => void sync()}
          >
            {syncing ? "Sincronizando…" : "Sincronizar agora"}
          </Button>
        </div>
      ) : (
        <p className="backup-note">
          Para usar o MySQL, defina <code>VITE_STORAGE_MODE=hybrid</code> (veja{" "}
          <code>docs/persistence.md</code>). Sem isso, nada muda: o backup em arquivo funciona do
          mesmo jeito.
        </p>
      )}

      {test && (
        <p className="backup-note" role="status">
          {test}
        </p>
      )}
    </Card>
  );
}
