import { persistenceConfig } from "../../persistence/config";
import { ApiError } from "./authClient";
import { resetDemoAccountsToDefault, resetLocalPasswordWithCode } from "./localAccounts";

// Password recovery across storage modes:
//   - firebase: sends reset e-mail with ActionCodeSettings + 650ms anti-enumeration floor + 60s client cooldown,
//               and verifies/confirms oobCode directly inside /login.
//   - local:    verifies single-use 128-bit PBKDF2-hashed recovery code (rotating a fresh code on success),
//               plus an explicit demo-password reset helper for the 3 seeded demonstration accounts.

export const RECOVERY_COOLDOWN_KEY = "devlife.auth.recovery-cooldown.v1";
export const RECOVERY_COOLDOWN_SECONDS = 60;

export const PASSWORD_RECOVERY_AVAILABLE =
  persistenceConfig.mode === "firebase" || persistenceConfig.mode === "local";

export const PASSWORD_RECOVERY_MESSAGE =
  persistenceConfig.mode === "firebase"
    ? "Informe o e-mail da conta. Se ela existir, você recebe uma mensagem com o link para criar uma nova senha."
    : persistenceConfig.mode === "local"
      ? "Informe seu usuário ou e-mail e o Código de Recuperação salvo no cadastro local, ou restaure as contas de demonstração."
      : "A recuperação de senha estará disponível em uma atualização futura.";

export function getRecoveryCooldownRemaining(now = Date.now()): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.sessionStorage?.getItem(RECOVERY_COOLDOWN_KEY);
    const until = raw ? Number(raw) : 0;
    if (!Number.isFinite(until) || until <= now) {
      window.sessionStorage?.removeItem(RECOVERY_COOLDOWN_KEY);
      return 0;
    }
    return Math.ceil((until - now) / 1000);
  } catch {
    return 0;
  }
}

export function startRecoveryCooldown(
  seconds = RECOVERY_COOLDOWN_SECONDS,
  now = Date.now(),
): number {
  const until = now + seconds * 1000;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage?.setItem(RECOVERY_COOLDOWN_KEY, String(until));
    } catch {
      // Ignore blocked sessionStorage.
    }
  }
  return seconds;
}

export interface PasswordRecoveryService {
  request(email: string): Promise<void>;
  verifyCode(oobCode: string): Promise<string>;
  confirmReset(oobCode: string, newPassword: string): Promise<void>;
  resetLocalWithCode(
    identifier: string,
    recoveryCode: string,
    newPassword: string,
  ): Promise<{ rotatedRecoveryCode: string }>;
  resetLocalDemoAccounts(username?: "brandassi" | "estudante" | "gestor"): void;
}

export const passwordRecovery: PasswordRecoveryService = {
  async request(email: string): Promise<void> {
    if (persistenceConfig.mode !== "firebase") {
      throw new ApiError("AUTH_DISABLED", PASSWORD_RECOVERY_MESSAGE, 503);
    }

    const remaining = getRecoveryCooldownRemaining();
    if (remaining > 0) {
      throw new ApiError(
        "TOO_MANY_REQUESTS",
        `Aguarde ${remaining}s antes de solicitar um novo link de recuperação.`,
        429,
      );
    }

    const { requestPasswordReset } = await import("./firebaseAuthService");
    await requestPasswordReset(email);
    startRecoveryCooldown();
  },

  async verifyCode(oobCode: string): Promise<string> {
    if (persistenceConfig.mode !== "firebase") {
      throw new ApiError("AUTH_DISABLED", PASSWORD_RECOVERY_MESSAGE, 503);
    }

    const { verifyResetCode } = await import("./firebaseAuthService");
    return verifyResetCode(oobCode);
  },

  async confirmReset(oobCode: string, newPassword: string): Promise<void> {
    if (persistenceConfig.mode !== "firebase") {
      throw new ApiError("AUTH_DISABLED", PASSWORD_RECOVERY_MESSAGE, 503);
    }

    const { confirmResetPassword } = await import("./firebaseAuthService");
    await confirmResetPassword(oobCode, newPassword);
  },

  async resetLocalWithCode(
    identifier: string,
    recoveryCode: string,
    newPassword: string,
  ): Promise<{ rotatedRecoveryCode: string }> {
    if (persistenceConfig.mode !== "local") {
      throw new ApiError("AUTH_DISABLED", "A recuperação por código local só se aplica ao modo local.", 400);
    }

    return resetLocalPasswordWithCode(identifier, recoveryCode, newPassword);
  },

  resetLocalDemoAccounts(username?: "brandassi" | "estudante" | "gestor"): void {
    if (persistenceConfig.mode !== "local") {
      throw new ApiError("AUTH_DISABLED", "As contas de demonstração só existem no modo local.", 400);
    }

    resetDemoAccountsToDefault(username);
  },
};
