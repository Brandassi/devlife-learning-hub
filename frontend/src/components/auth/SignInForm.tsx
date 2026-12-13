import { useState } from "react";
import type { FormEvent } from "react";
import { persistenceConfig } from "../../persistence/config";
import { ApiError, describeApiError } from "../../platform/auth/authClient";
import { enterApp, signIn } from "../../platform/auth/authenticationService";
import Button from "../ui/Button";
import AuthAlert from "./AuthAlert";
import { classifyAuthFailure } from "./authFailure";
import type { AuthFailureKind } from "./authFailure";
import Field from "./Field";

// One form for everyone: the same fields whether the person is an administrator
// or a student. Which experience they get is decided by the server's answer.
export default function SignInForm({ next, onForgotPassword }: { next: string | null; onForgotPassword?: () => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  // Staying signed in on a device is something the person chooses: the box starts unchecked.
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ kind: AuthFailureKind; message: string } | null>(null);
  const [missing, setMissing] = useState<{ identifier?: string; password?: string }>({});

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = {
      identifier: identifier.trim() ? undefined : persistenceConfig.mode === "firebase" ? "Informe seu e-mail." : "Informe seu e-mail ou usuário.",
      password: password ? undefined : "Informe sua senha.",
    };

    setMissing(problems);
    setFailure(null);

    if (problems.identifier || problems.password) {
      return;
    }

    setBusy(true);

    try {
      enterApp(await signIn({ identifier: identifier.trim(), password, remember }), next);
    } catch (error) {
      setFailure({ kind: classifyAuthFailure(error instanceof ApiError ? error.code : undefined), message: describeApiError(error) });
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field
        label={persistenceConfig.mode === "firebase" ? "E-mail" : "E-mail ou usuário"}
        autoComplete="username"
        autoFocus
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
        error={missing.identifier}
      />

      <Field
        label="Senha"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={missing.password}
      />

      <div className="auth-form__row">
        <label className="auth-check">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          <span>Lembrar sessão</span>
        </label>

        {onForgotPassword && (
          <button type="button" className="auth-link" onClick={onForgotPassword}>
            Esqueci minha senha
          </button>
        )}
      </div>

      {failure && <AuthAlert kind={failure.kind} message={failure.message} />}

      <Button type="submit" variant="primary" fullWidth disabled={busy}>
        {busy ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
