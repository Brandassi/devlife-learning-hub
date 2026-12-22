// What each permission means, in words. The server names the permissions; these
// are only their descriptions for the Roles page.

export const permissionLabels: Record<string, { title: string; detail: string }> = {
  "learning:use": { title: "Usar o aprendizado", detail: "Aulas, prática, revisões, coach, grafo e análises pessoais." },
  "system:auto-sync": {
    title: "Sincronização automática",
    detail: "A Devlife manter o navegador e o Firebase em dia, sozinha. Não é uma ação da pessoa.",
  },
  "admin:manual-sync": {
    title: "Sincronização manual",
    detail: "Enviar o navegador ao Firebase ou trazer o Firebase ao navegador, de propósito.",
  },
  "device:view-own": { title: "Ver o próprio dispositivo", detail: "O navegador que a pessoa está usando." },
  "device:rename-own": { title: "Renomear o próprio dispositivo", detail: "Dar um nome ao navegador em uso." },
  "audit:view-own": { title: "Ver o próprio histórico", detail: "O histórico de sincronização deste navegador." },
  "audit:view-all": { title: "Ver todo o histórico", detail: "A auditoria de sincronização de todos." },
  "platform:view": { title: "Ver a plataforma", detail: "O painel da plataforma e a matriz de papéis." },
  "leadership:view": { title: "Visão de gestão", detail: "O progresso, a governança e os direcionamentos dos colaboradores." },
  "analytics:view-all": { title: "Análises do sistema", detail: "Linha do tempo e métricas globais." },
  "user:manage": { title: "Gerenciar usuários", detail: "Atualizar, desativar e reativar contas; a criação depende do modo de armazenamento." },
  "user:create-administrator": {
    title: "Conceder acesso de administrador",
    detail: "Somente um administrador concede esse papel a outra pessoa.",
  },
};

export const roleLabels = {
  ADMIN: "Administrador",
  MANAGER: "Gestora / Liderança",
  MODERATOR: "Moderador",
  STUDENT: "Colaborador",
} as const;
