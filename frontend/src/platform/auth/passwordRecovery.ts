// Password recovery is not built: there is no backend for it and this sprint does
// not add one. This is where it will plug in, so the screen that asks for it
// (components/auth/ForgotPasswordPanel) does not change when it exists.

export const PASSWORD_RECOVERY_AVAILABLE = false;

export const PASSWORD_RECOVERY_MESSAGE = "A recuperação de senha estará disponível em uma atualização futura.";

export interface PasswordRecoveryService {
  request(email: string): Promise<void>;
}

// Until recovery exists, asking for it is an error, not a silent no-op.
export const passwordRecovery: PasswordRecoveryService = {
  request(): Promise<void> {
    return Promise.reject(new Error(PASSWORD_RECOVERY_MESSAGE));
  },
};
