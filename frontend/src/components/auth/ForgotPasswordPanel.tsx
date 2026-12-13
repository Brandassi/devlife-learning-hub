import { useState } from "react";
import type { FormEvent } from "react";
import { describeApiError } from "../../platform/auth/authClient";
import { checkEmail } from "../../platform/auth/formRules";
import { PASSWORD_RECOVERY_AVAILABLE, PASSWORD_RECOVERY_MESSAGE, PASSWORD_RECOVERY_SENT_MESSAGE, passwordRecovery } from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";

// The screen of password recovery. Where recovery is built (Firebase) it sends the reset e-mail; where it is not, it
// says so and does nothing. It never says whether an address has an account. The way back to the login is the one
// link the page (pages/Login) shows under the form.
export default function ForgotPasswordPanel() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    const problem = checkEmail(email);

    setError(problem);

    if (problem) {
      return;
    }

    setBusy(true);

    try {
      await passwordRecovery.request(email);
      setSent(true);
    } catch (failure) {
      setError(describeApiError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="auth-note" role="status">
        {sent ? PASSWORD_RECOVERY_SENT_MESSAGE : PASSWORD_RECOVERY_MESSAGE}
      </p>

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

      <Button type="submit" variant="neutral" fullWidth disabled={!PASSWORD_RECOVERY_AVAILABLE || busy}>
        {busy ? "Enviando…" : "Enviar instruções"}
      </Button>
    </form>
  );
}
