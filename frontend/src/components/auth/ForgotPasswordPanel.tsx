import { PASSWORD_RECOVERY_AVAILABLE, PASSWORD_RECOVERY_MESSAGE } from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";

// The screen of password recovery, UI only: it says it is coming and does
// nothing. It does not send anything anywhere.
export default function ForgotPasswordPanel() {
  return (
    <div className="auth-form">
      <p className="auth-note" role="status">
        {PASSWORD_RECOVERY_MESSAGE}
      </p>

      <Field label="E-mail" type="email" autoComplete="email" disabled placeholder="voce@exemplo.com" />

      <Button type="button" variant="neutral" fullWidth disabled={!PASSWORD_RECOVERY_AVAILABLE}>
        Enviar instruções
      </Button>
    </div>
  );
}
