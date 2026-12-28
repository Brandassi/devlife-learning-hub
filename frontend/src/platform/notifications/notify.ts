import { toast } from "sonner";

// Every notification the platform shows, in one place and in one voice. Each one
// is an event the sprint names; screens call these, never `toast` itself, so the
// wording and the duration stay the same wherever they come from.
//
// Technical diagnostics reach administrators only: a student is told, at most,
// that DevLife is taking care of it.

const SHORT = 4_000;
const LONG = 7_000;

const roleLabels = {
  ADMIN: "administrador",
  MANAGER: "gestora / liderança",
  MODERATOR: "moderador",
  STUDENT: "colaborador",
} as const;

export const notify = {

  conflictResolved(title: string, mode: "mine" | "theirs" | "merged" = "merged") {
    const description =
      mode === "mine"
        ? `${title}: a versão deste dispositivo (local) foi mantida e sincronizada.`
        : mode === "theirs"
          ? `${title}: a versão do outro dispositivo (remoto) foi adotada neste navegador.`
          : `${title}: a versão combinada já está em todos os seus dispositivos.`;
    toast.success("Conflito resolvido", { description, duration: SHORT });
  },

  conflictKeptEdit(title: string) {
    toast("Conflito resolvido", {
      description: `${title}: você editou o texto enquanto decidia, então a sua edição foi mantida e será sincronizada.`,
      duration: LONG,
    });
  },

  conflictFailure(message: string) {
    toast.error("Não foi possível resolver o conflito", { id: "conflict-failure", description: message, duration: LONG });
  },

  conflictDetected(count: number) {
    toast(count === 1 ? "Uma anotação foi editada em dois dispositivos" : `${count} anotações foram editadas em dois dispositivos`, {
      id: "conflict-detected",
      description: "Escolha qual versão manter em Conflitos, na barra lateral. Nada foi apagado.",
      duration: LONG,
    });
  },
  loginSuccess(name: string) {
    toast.success(`Olá, ${name}`, { id: "login-success", description: "Você entrou na Devlife.", duration: SHORT });
  },

  loginFailure(message: string) {
    toast.error("Não foi possível entrar", { id: "login-failure", description: message, duration: LONG });
  },

  registrationSuccess(name: string) {
    toast.success("Conta criada", {
      id: "registration-success",
      description: `Bem-vindo à Devlife, ${name}.`,
      duration: SHORT,
    });
  },

  registrationFailure(message: string) {
    toast.error("Não foi possível criar a conta", {
      id: "registration-failure",
      description: message,
      duration: LONG,
    });
  },

  userCreated(name: string, role: keyof typeof roleLabels) {
    toast.success("Usuário criado", { description: `${name} entrou como ${roleLabels[role]}.`, duration: SHORT });
  },

  userUpdated(name: string) {
    toast.success("Usuário atualizado", { description: name, duration: SHORT });
  },

  userDisabled(name: string) {
    toast("Usuário desativado", {
      description: `${name} não consegue mais entrar e suas sessões foram encerradas.`,
      duration: SHORT,
    });
  },

  userActivated(name: string) {
    toast.success("Usuário reativado", { description: `${name} já pode entrar de novo.`, duration: SHORT });
  },

  userDeleted(name: string) {
    toast.success("Usuário excluído", {
      description: `${name} foi removido permanentemente da plataforma.`,
      duration: SHORT,
    });
  },

  passwordUpdated() {
    toast.success("Senha atualizada", {
      description: "Sua nova senha foi salva com segurança no banco de dados.",
      duration: SHORT,
    });
  },

  feedbackSaved() {
    toast.success("Direcionamento salvo", {
      description: "A meta e as observações da sprint já estão disponíveis para o colaborador.",
      duration: SHORT,
    });
  },

  feedbackAcknowledged() {
    toast.success("Leitura confirmada", {
      description: "Sua liderança foi notificada de que você está ciente deste direcionamento.",
      duration: SHORT,
    });
  },

  feedbackReplied() {
    toast.success("Resposta enviada", {
      description: "Seu comentário técnico foi registrado no histórico do alinhamento 1:1.",
      duration: SHORT,
    });
  },

  userFailure(message: string) {
    toast.error("Não foi possível concluir", { description: message, duration: LONG });
  },

  signedOut() {
    toast.success("Você saiu da Devlife", { id: "signed-out", description: "Seus dados continuam guardados neste navegador, na sua conta.", duration: SHORT });
  },

  sessionExpired() {
    toast.warning("Sua sessão terminou", {
      id: "session-expired",
      description: "Entre novamente para continuar. Seus dados no navegador estão preservados.",
      duration: LONG,
    });
  },

  syncSuccess(detail: string) {
    toast.success("Sincronização concluída", { description: detail, duration: SHORT });
  },

  syncFailure(detail: string) {
    toast.error("A sincronização falhou", { description: detail, duration: LONG });
  },

  deviceRegistered(name: string) {
    toast("Dispositivo registrado", { id: "device-registered", description: name, duration: SHORT });
  },

  // Runtime events (Sprint 21.5). The connection ones share an id, so "restored"
  // replaces "lost" instead of stacking under it.
  backendDisconnected() {
    toast.warning("Server connection lost.", {
      id: "backend-connection",
      description: "Attempting reconnection...",
      duration: Infinity,
    });
  },

  backendConnected() {
    toast.success("Connection restored.", { id: "backend-connection", description: "Backend Connected", duration: SHORT });
  },

  authenticationRecovered() {
    toast.success("Authentication Recovered", { id: "runtime-auth", description: "O login voltou a funcionar.", duration: SHORT });
  },

  databaseUnavailable() {
    toast.error("Database Unavailable", {
      id: "runtime-database",
      description: "O MySQL não responde. A Devlife tenta reconectar sozinha; seus dados no navegador estão preservados.",
      duration: LONG,
    });
  },

  databaseReconnected() {
    toast.success("Database Reconnected", { id: "runtime-database", description: "O MySQL voltou.", duration: SHORT });
  },

  runtimeReady() {
    toast.success("Runtime Ready", { id: "runtime-ready", description: "Ponte, banco, autenticação e sincronização em ordem.", duration: SHORT });
  },

  lessonCompleted(title?: string) {
    toast.success("Aula concluída!", {
      id: "lesson-completed",
      description: title
        ? `“${title}” foi consolidada na sua trilha de evolução.`
        : "Mais um conceito consolidado na sua trilha de evolução.",
      duration: SHORT,
    });
  },

  courseCompletedShared(title: string) {
    toast.success("Conquista copiada!", {
      id: "course-completed-shared",
      description: `O resumo da conclusão de ${title} foi copiado para a área de transferência.`,
      duration: SHORT,
    });
  },
};

// Messages that must outlive a page load: signing in and out reloads the app (a
// clean start, with the right stores), and the toast belongs to the page that
// comes after.
export type FlashMessage =
  | { kind: "login-success"; name: string }
  | { kind: "registration-success"; name: string }
  | { kind: "session-expired" }
  | { kind: "signed-out" }
  | { kind: "device-registered"; name: string };

const FLASH_KEY = "devlife.flash.v1";

export function queueFlash(message: FlashMessage): void {
  try {
    const queued = readFlashes();

    window.sessionStorage.setItem(FLASH_KEY, JSON.stringify([...queued, message]));
  } catch {
    // Without session storage the message is simply not shown.
  }
}

function readFlashes(): FlashMessage[] {
  try {
    const raw = window.sessionStorage.getItem(FLASH_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);

    return Array.isArray(parsed) ? (parsed as FlashMessage[]) : [];
  } catch {
    return [];
  }
}

export function showFlashes(): void {
  const queued = readFlashes();

  try {
    window.sessionStorage.removeItem(FLASH_KEY);
  } catch {
    // Nothing to clear.
  }

  for (const message of queued) {
    switch (message.kind) {
      case "login-success":
        notify.loginSuccess(message.name);
        break;
      case "registration-success":
        notify.registrationSuccess(message.name);
        break;
      case "session-expired":
        notify.sessionExpired();
        break;
      case "signed-out":
        notify.signedOut();
        break;
      case "device-registered":
        notify.deviceRegistered(message.name);
        break;
    }
  }
}
