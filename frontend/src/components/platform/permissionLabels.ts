// What each permission means, in words. The server names the permissions; these
// are only their descriptions for the Roles page.

export const permissionLabels: Record<string, { title: string; detail: string }> = {
  "learning:use": { title: "Usar o aprendizado", detail: "Aulas, prática, revisões, coach, grafo e análises pessoais." },
  "system:auto-sync": {
    title: "Sincronização automática",
    detail: "A Devlife manter o navegador e o MySQL em dia, sozinha. Não é uma ação da pessoa.",
  },
  "admin:manual-sync": {
    title: "Sincronização manual",
    detail: "Enviar o navegador ao MySQL ou trazer o MySQL ao navegador, de propósito.",
  },
  "sync:view": { title: "Ver a sincronização", detail: "Central de sincronização: saúde, pendências e histórico." },
  "device:view-own": { title: "Ver o próprio dispositivo", detail: "O navegador que a pessoa está usando." },
  "device:rename-own": { title: "Renomear o próprio dispositivo", detail: "Dar um nome ao navegador em uso." },
  "device:view-all": { title: "Ver todos os dispositivos", detail: "Os navegadores de todos os usuários." },
  "audit:view-own": { title: "Ver o próprio histórico", detail: "O histórico de sincronização deste navegador." },
  "audit:view-all": { title: "Ver todo o histórico", detail: "A auditoria de sincronização de todos." },
  "platform:view": { title: "Ver a plataforma", detail: "O painel da plataforma e a matriz de papéis." },
  "leadership:view": { title: "Visão de gestão", detail: "O progresso, a governança e os direcionamentos dos colaboradores." },
  "analytics:view-all": { title: "Análises do sistema", detail: "Linha do tempo e métricas globais." },
  "recovery:use": { title: "Recuperação", detail: "Backup, restauração e armazenamento." },
  "user:manage": { title: "Gerenciar usuários", detail: "Criar estudantes, atualizar, desativar e reativar." },
  "user:create-administrator": {
    title: "Criar administradores",
    detail: "Somente um administrador cria outro administrador.",
  },
};

export const roleLabels = {
  ADMIN: "Administrador",
  MANAGER: "Gestora / Liderança",
  MODERATOR: "Moderador",
  STUDENT: "Colaborador",
} as const;
