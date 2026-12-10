import type { StorageMode } from "../../persistence/config";
import type { SyncOperation, SyncOutcome, SyncTrigger } from "../../persistence/syncService";
import type { DeviceStatus } from "../../platform/device/deviceRegistry";
import type {
  ConnectionState,
  HealthCheckId,
  HealthLevel,
  HealthReason,
} from "../../platform/sync/syncHealth";

// The wording of the Sync Center. The platform layer (src/platform) only
// produces states and numbers.

export const modeLabels: Record<StorageMode, { title: string; detail: string }> = {
  local: { title: "Local", detail: "Os dados ficam só neste navegador." },
  hybrid: {
    title: "Híbrido",
    detail: "Navegador e MySQL em conjunto: se o banco cair, o navegador continua com tudo.",
  },
  mysql: {
    title: "Nuvem",
    detail: "O MySQL é o repositório oficial; o navegador guarda a cópia de trabalho.",
  },
  firebase: {
    title: "Firebase",
    detail: "O Cloud Firestore guarda a cópia da sua conta; o navegador guarda a cópia de trabalho e continua funcionando sem conexão.",
  },
};

export const connectionLabels: Record<ConnectionState, string> = {
  online: "Online",
  offline: "Offline",
  unknown: "Não verificável",
  disabled: "Desativado",
};

export const healthTitles: Record<HealthLevel, string> = {
  healthy: "Tudo em dia",
  attention: "Requer atenção",
  critical: "Requer ação",
  disabled: "Sincronização desligada",
  checking: "Verificando…",
};

export const healthLeads: Record<HealthLevel, string> = {
  healthy: "O navegador e o MySQL estão de acordo e nada está esperando para ser gravado.",
  attention: "A Devlife continua funcionando com os dados do navegador, mas algo está atrasado ou fora do ar.",
  critical: "Há algo que a Devlife não consegue resolver sozinha. Veja abaixo o que fazer.",
  disabled: "No modo Local os dados ficam só neste navegador. Não há nada para sincronizar.",
  checking: "Consultando o bridge e o banco de dados.",
};

export const reasonTexts: Record<HealthReason, string> = {
  conflict: "Os dados do navegador e os do MySQL são diferentes e mudaram dos dois lados. Resolva o conflito na página Recuperação.",
  error: "O MySQL respondeu com um erro. Veja a página Recuperação para os detalhes.",
  "bridge-offline": "O bridge não responde. Suba-o para o MySQL receber as alterações; o navegador guarda tudo até lá.",
  "database-offline": "O bridge responde, mas o banco de dados não está disponível.",
  "pending-writes": "Há alterações no navegador que o MySQL ainda não recebeu.",
  "signature-mismatch": "As duas cópias dos dados são diferentes, embora a Devlife as considere sincronizadas.",
  "sync-delay": "As alterações pendentes estão esperando há mais tempo do que o normal.",
};

export const checkLabels: Record<HealthCheckId, string> = {
  bridge: "Bridge",
  database: "Banco de dados",
  pending: "Escritas pendentes",
  signature: "Divergência de assinatura",
  delay: "Atraso de sincronização",
};

export const operationLabels: Record<SyncOperation, string> = {
  push: "Envio (push)",
  pull: "Recebimento (pull)",
  sync: "Sincronização",
};

export const outcomeLabels: Record<SyncOutcome, string> = {
  success: "Sucesso",
  failed: "Falha",
  conflict: "Conflito",
};

export const triggerLabels: Record<SyncTrigger, string> = {
  startup: "ao abrir",
  auto: "automático",
  manual: "manual",
  conflict: "resolução de conflito",
  restore: "restauração",
};

export const deviceStatusLabels: Record<DeviceStatus, string> = {
  active: "Ativo",
  idle: "Ocioso",
  inactive: "Inativo",
};
