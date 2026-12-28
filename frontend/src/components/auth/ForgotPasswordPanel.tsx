import { useState } from "react";
import type { FormEvent } from "react";
import { describeApiError } from "../../platform/auth/authClient";
import { MAX_EMAIL_LENGTH, checkEmail } from "../../platform/auth/formRules";
import { PASSWORD_RECOVERY_AVAILABLE, PASSWORD_RECOVERY_MESSAGE, passwordRecovery } from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";

// The screen of password recovery. Where recovery is built (Firebase) it sends the reset e-mail; where it is not, it
// says so and does nothing. It never says whether an address has an account.
export default function ForgotPasswordPanel({ onDone }: { onDone?: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problem = checkEmail(email);

    if (problem) {
      setSent(false);
      setError(problem);
      return;
    }

    setError(null);
    setSent(false);
    setBusy(true);

    try {
      await passwordRecovery.request(email.trim());
      setSent(true);
    } catch (failure) {
      setSent(false);
      setError(describeApiError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="auth-note" role="status">
        {sent && !error
          ? "Se houver uma conta com esse e-mail, a mensagem já está a caminho. Confira também a caixa de spam."
          : PASSWORD_RECOVERY_MESSAGE}
      </p>

      <Field
        label="E-mail"
        type="email"
        autoComplete="email"
        maxLength={MAX_EMAIL_LENGTH}
        placeholder="voce@exemplo.com"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (error) setError(null);
        }}
        error={error ?? undefined}
        disabled={!PASSWORD_RECOVERY_AVAILABLE}
      />

      <Button type="submit" variant="neutral" fullWidth disabled={!PASSWORD_RECOVERY_AVAILABLE || busy}>
        {busy ? "Enviando…" : "Enviar instruções"}
      </Button>

      {onDone && (
        <Button type="button" variant="neutral" subtle fullWidth onClick={onDone}>
          Voltar para o login
        </Button>
      )}
    </form>
  );
}
