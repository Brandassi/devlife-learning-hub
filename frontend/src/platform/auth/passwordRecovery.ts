import { persistenceConfig } from "../../persistence/config";

// Password recovery. Where there is a server to ask (Firebase Authentication) it sends the reset e-mail; everywhere
// else it is not built, and asking for it is an error, not a silent no-op (the Java bridge has no way to e-mail anybody).
//
// The screen that asks for it (components/auth/ForgotPasswordPanel) does not change between the two.

export const PASSWORD_RECOVERY_AVAILABLE = persistenceConfig.mode === "firebase";

export const PASSWORD_RECOVERY_MESSAGE = PASSWORD_RECOVERY_AVAILABLE
  ? "Informe o e-mail da conta. Se ela existir, você recebe uma mensagem com o link para criar uma nova senha."
  : "A recuperação de senha estará disponível em uma atualização futura.";

// The same answer whether the address has an account or not.
export const PASSWORD_RECOVERY_SENT_MESSAGE =
  "Se este e-mail estiver cadastrado, você receberá as instruções para redefinir sua senha em instantes. Verifique também a pasta de spam.";

export interface PasswordRecoveryService {
  request(email: string): Promise<void>;
}

export const passwordRecovery: PasswordRecoveryService = {
  async request(email: string): Promise<void> {
    if (!PASSWORD_RECOVERY_AVAILABLE) {
      throw new Error(PASSWORD_RECOVERY_MESSAGE);
    }

    const { requestPasswordReset } = await import("./firebaseAuthService");

    await requestPasswordReset(email);
  },
};
