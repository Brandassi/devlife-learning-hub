import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, describeApiError } from "../../platform/auth/authClient";
import { checkEmail } from "../../platform/auth/formRules";
import { notify } from "../../platform/notifications/notify";
import { PASSWORD_RECOVERY_AVAILABLE, PASSWORD_RECOVERY_MESSAGE, PASSWORD_RECOVERY_SENT_MESSAGE, passwordRecovery } from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";

// The screen of password recovery. Where recovery is built (Firebase) it sends the reset e-mail; where it is not, it
// says so and does nothing. It never says whether an address has an account. The way back to the login is the one
// link the page (pages/Login) shows under the form.
export default function ForgotPasswordPanel() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    setFailure(null);

    const problem = checkEmail(email);

    setError(problem);

    if (problem) {
      return;
    }

    setBusy(true);

    try {
      await passwordRecovery.request(email);
      setSent(true);
      notify.passwordResetSent();
    } catch (caught) {
      // A problem with the address is shown at the field; anything else (no connection, too many tries) above the button.
      if (caught instanceof ApiError && caught.field === "email") {
        setError(caught.message);
      } else {
        setFailure(describeApiError(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {(sent || !PASSWORD_RECOVERY_AVAILABLE) && (
        <p className={sent ? "auth-note auth-note--success" : "auth-note"} role="status">
          {sent ? PASSWORD_RECOVERY_SENT_MESSAGE : PASSWORD_RECOVERY_MESSAGE}
        </p>
      )}

      <Field
        label="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="voce@exemplo.com"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={error ?? undefined}
        disabled={!PASSWORD_RECOVERY_AVAILABLE}
      />

      {failure && (
        <p className="auth-form__error" role="alert">
          {failure}
        </p>
      )}

      <Button type="submit" variant="primary" fullWidth disabled={!PASSWORD_RECOVERY_AVAILABLE || busy}>
        {busy ? "Enviando…" : "Enviar instruções"}
      </Button>
    </form>
  );
}
