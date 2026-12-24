import { toast } from "sonner";

// Every notification the platform shows, in one place and in one voice. Each one
// is an event the sprint names; screens call these, never `toast` itself, so the
// wording and the duration stay the same wherever they come from.
//
// Technical diagnostics reach administrators only: a student is told, at most,
// that DevLife is taking care of it.

const SHORT = 4_000;
const LONG = 7_000;

export const notify = {

  conflictResolved(title: string) {
    toast.success("Conflito resolvido", { description: `${title}: a versão combinada já está em todos os seus dispositivos.`, duration: SHORT });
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

  userUpdated(name: string) {
    toast.success("Usuário atualizado", { description: name, duration: SHORT });
  },

  userDisabled(name: string) {
    toast("Usuário desativado", {
      description: `${name} não consegue mais entrar e é desconectado(a) em instantes.`,
      duration: SHORT,
    });
  },

  userActivated(name: string) {
    toast.success("Usuário reativado", { description: `${name} já pode entrar de novo.`, duration: SHORT });
  },

  passwordUpdated() {
    toast.success("Senha atualizada", {
      description: "Sua senha foi alterada com sucesso.",
      duration: SHORT,
    });
  },

  passwordResetSent() {
    toast.success("Verifique seu e-mail", {
      id: "password-reset-sent",
      description: "Se o e-mail estiver cadastrado, o link para criar uma nova senha já está a caminho.",
      duration: LONG,
    });
  },

  passwordResetDone() {
    toast.success("Senha redefinida", {
      id: "password-reset-done",
      description: "Entre com a sua nova senha.",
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

  accountDisabled() {
    toast.error("Conta desativada", {
      id: "account-disabled",
      description: "Esta conta foi desativada. Entre em contato com a administração.",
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

  courseCompleted(title: string) {
    toast.success("Trilha 100% concluída!", {
      id: "course-completed",
      description: `Parabéns! Você dominou todos os módulos de ${title}.`,
      duration: LONG,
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
  | { kind: "account-disabled" }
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
      case "account-disabled":
        notify.accountDisabled();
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
