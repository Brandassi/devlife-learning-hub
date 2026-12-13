import { KeyRound } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Field from "../../components/auth/Field";
import { useFocusOnFailure } from "../../components/auth/focusFirstProblem";
import Breadcrumb from "../../components/ui/Breadcrumb";
import Button from "../../components/ui/Button";
import { useAuth } from "../../hooks/useAuth";
import { describeApiError } from "../../platform/auth/authClient";
import { checkConfirmation, checkPassword, collect, serverFieldError } from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { updateOwnPassword } from "../../platform/auth/userService";
import { paths } from "../../routes";

// Minha conta → Segurança: every signed-in person changes their own password here.
// Passwords are used exactly as typed (no trimming).
export default function AccountSecurity() {
  const { session } = useAuth();
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusOnFailure(form, attempt);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    setFormError(null);

    const found = collect({
      currentPassword: currentPassword === "" ? "Informe a senha atual." : null,
      password: checkPassword(newPassword),
      confirmPassword: checkConfirmation(newPassword, confirmation),
    });

    if (found.password === undefined && newPassword === currentPassword) {
      found.password = "A nova senha deve ser diferente da senha atual.";
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      setAttempt((value) => value + 1);

      return;
    }

    setBusy(true);

    try {
      await updateOwnPassword(session.userId, currentPassword, newPassword, confirmation);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setDone(true);
    } catch (error) {
      const onField = serverFieldError(error);

      setErrors(onField);

      if (Object.keys(onField).length === 0) {
        setFormError(describeApiError(error));
      }

      setAttempt((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-security" aria-labelledby="account-security-title">
      <Breadcrumb items={[{ label: "Início", to: paths.home }, { label: "Minha conta", to: paths.accountSecurity }]} />

      <h1 className="page-title" id="account-security-title">
        Minha conta
      </h1>
      <p className="page-subtitle">Segurança: altere a senha de acesso da sua conta.</p>

      <form ref={form} className="auth-form account-security__form" onSubmit={(event) => void submit(event)} noValidate>
        <h2 className="account-security__heading">
          <KeyRound size={18} strokeWidth={1.8} aria-hidden="true" />
          Alterar minha senha
        </h2>

        {/* The account's login, for password managers: they save the new password against it. */}
        <input
          className="visually-hidden"
          type="text"
          name="username"
          autoComplete="username"
          value={session.user?.email ?? ""}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />

        <Field
          label="Senha atual"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          error={errors.currentPassword}
        />

        <Field
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 8 caracteres."
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          error={errors.password}
        />

        <Field
          label="Confirmar nova senha"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          error={errors.confirmPassword}
        />

        {formError && (
          <p className="auth-form__error" role="alert">
            {formError}
          </p>
        )}

        {done && (
          <p className="account-security__success" role="status">
            Sua senha foi alterada com sucesso.
          </p>
        )}

        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Alterando…" : "Alterar senha"}
        </Button>
      </form>
    </section>
  );
}
