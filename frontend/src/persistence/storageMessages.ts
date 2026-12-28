import type { StorageErrorCode } from "./errors";

// What to tell the learner for each failure: what happened, and what to do.
export interface StorageMessage {
  title: string;
  hint: string;
}

const MESSAGES: Record<StorageErrorCode, StorageMessage> = {
  SERVER_UNREACHABLE: {
    title: "Servidor de persistência fora do ar",
    hint: "Inicie a ponte Java (mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner). Enquanto isso o DevLife segue salvando no navegador.",
  },
  CONNECTION_REFUSED: {
    title: "Conexão com o MySQL recusada",
    hint: "O MySQL não está aceitando conexões. Verifique se o serviço está ativo (sudo service mysql start) e se host e porta estão corretos.",
  },
  DATABASE_UNAVAILABLE: {
    title: "MySQL indisponível",
    hint: "O banco não respondeu a tempo. Verifique a rede e o serviço do MySQL.",
  },
  INVALID_CREDENTIALS: {
    title: "Usuário ou senha do MySQL inválidos",
    hint: "Confira DEVLIFE_MYSQL_USER e DEVLIFE_MYSQL_PASSWORD (ou config/storage.properties) e as permissões do usuário no banco devlife.",
  },
  MISSING_DATABASE: {
    title: "O banco devlife não existe",
    hint: "Crie o banco e as tabelas com: mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner -Dexec.args=--init-schema",
  },
  MISSING_SCHEMA: {
    title: "Tabelas do DevLife ausentes no MySQL",
    hint: "Instale o esquema com --init-schema (veja docs/persistence.md).",
  },
  INVALID_DATA: {
    title: "O MySQL recusou os dados",
    hint: "Os dados enviados violam o esquema. Os dados do navegador não foram alterados.",
  },
  STORAGE_DISABLED: {
    title: "A ponte está em modo local",
    hint: "Inicie a ponte com storage.mode=hybrid ou mysql (DEVLIFE_STORAGE_MODE).",
  },
  NOT_FOUND: {
    title: "Endereço de persistência desconhecido",
    hint: "Confira VITE_STORAGE_API_URL.",
  },
  PAYLOAD_TOO_LARGE: {
    title: "Dados grandes demais para o servidor",
    hint: "O limite por requisição é de 16 MB.",
  },
  INTERNAL: {
    title: "Erro inesperado no armazenamento",
    hint: "Veja o log da ponte Java para detalhes.",
  },
  UNAUTHENTICATED: {
    title: "É preciso entrar para sincronizar",
    hint: "Entre novamente em /login.",
  },
  SESSION_EXPIRED: {
    title: "A sessão terminou",
    hint: "Entre novamente em /login; seus dados no navegador não foram alterados.",
  },
  FORBIDDEN: {
    title: "Sem permissão para esta ação",
    hint: "Somente administradores enviam ou trazem dados manualmente.",
  },
  LOCAL_STORAGE_UNAVAILABLE: {
    title: "Armazenamento do navegador indisponível",
    hint: "O navegador bloqueou o armazenamento local (modo privado ou permissões). Exporte um backup assim que possível.",
  },
  QUOTA_EXCEEDED: {
    title: "O navegador está sem espaço",
    hint: "Libere espaço do site nas configurações do navegador e tente novamente. Nada foi alterado.",
  },
  REMOTE_QUOTA_EXCEEDED: {
    title: "Limite diário de sincronização na nuvem atingido",
    hint: "Seus dados continuam salvos neste navegador e sincronizam automaticamente quando a cota renovar.",
  },
  CORRUPT_BACKUP: {
    title: "Backup corrompido",
    hint: "O arquivo não é um JSON válido. Use um arquivo gerado pelo botão Exportar backup.",
  },
  UNSUPPORTED_VERSION: {
    title: "Versão de backup não suportada",
    hint: "Este DevLife só lê backups na versão 1. Gere o backup novamente na versão que o criou.",
  },
  MISSING_SECTION: {
    title: "Backup incompleto",
    hint: "O arquivo não tem todas as seções obrigatórias. Nada foi alterado.",
  },
  INVALID_STRUCTURE: {
    title: "Estrutura de backup inválida",
    hint: "O arquivo tem o formato de um backup, mas alguma seção está malformada. Nada foi alterado.",
  },
};

export function describeStorageError(code: StorageErrorCode): StorageMessage {
  return MESSAGES[code];
}
