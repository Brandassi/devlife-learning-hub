import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { persistenceConfig } from "../../persistence/config";
import { ApiError, describeApiError } from "../../platform/auth/authClient";
import { enterApp, signIn } from "../../platform/auth/authenticationService";
import Button from "../ui/Button";
import AuthAlert from "./AuthAlert";
import { classifyAuthFailure } from "./authFailure";
import type { AuthFailureKind } from "./authFailure";
import Field from "./Field";
import { isTouchDevice, useFocusOnFailure } from "./focusFirstProblem";

// One form for everyone: the same fields whether the person is an administrator
// or a student. Which experience they get is decided by the server's answer.
export default function SignInForm({ next, onForgotPassword }: { next: string | null; onForgotPassword?: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  // Staying signed in on a device is something the person chooses: the box starts unchecked.
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ kind: AuthFailureKind; message: string } | null>(null);
  const [missing, setMissing] = useState<{ identifier?: string; password?: string }>({});
  // On Firebase the login is the e-mail; the other modes also accept a username.
  const emailOnly = persistenceConfig.mode === "firebase";

  useFocusOnFailure(form, attempt);

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = {
      identifier: identifier.trim() ? undefined : emailOnly ? "Informe seu e-mail." : "Informe seu e-mail ou usuário.",
      password: password ? undefined : "Informe sua senha.",
    };

    setMissing(problems);
    setFailure(null);

    if (problems.identifier || problems.password) {
      setAttempt((value) => value + 1);

      return;
    }

    setBusy(true);

    try {
      enterApp(await signIn({ identifier: identifier.trim(), password, remember }), next);
    } catch (error) {
      setFailure({ kind: classifyAuthFailure(error instanceof ApiError ? error.code : undefined), message: describeApiError(error) });
      setAttempt((value) => value + 1);
      setBusy(false);
    }
  }

  return (
    <form ref={form} className="auth-form" onSubmit={submit} noValidate>
      <Field
        label={emailOnly ? "E-mail" : "E-mail ou usuário"}
        type={emailOnly ? "email" : "text"}
        inputMode={emailOnly ? "email" : "text"}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={!isTouchDevice()}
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
