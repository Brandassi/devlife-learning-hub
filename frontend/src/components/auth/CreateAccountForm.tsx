import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { describeApiError } from "../../platform/auth/authClient";
import { enterApp, registerAccountWithRecovery } from "../../platform/auth/authenticationService";
import type { AuthSession } from "../../platform/auth/authTypes";
import {
  checkConfirmation,
  checkEmail,
  checkName,
  checkPhone,
  checkStrongPassword,
  checkUsername,
  collect,
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
  serverFieldError,
} from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { notify } from "../../platform/notifications/notify";
import Button from "../ui/Button";
import Field from "./Field";
import PasswordStrengthMeter from "./PasswordStrengthMeter";

const EMPTY = {
  firstName: "",
  lastName: "",
  username: "",
  phone: "",
  email: "",
  password: "",
  confirmPassword: "",
};

// Anyone may create an account, and it is always a student's: the role is not
// something this form can ask for, and the server would ignore it if it did.
export default function CreateAccountForm({ next }: { next: string | null }) {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [createdLocal, setCreatedLocal] = useState<{
    session: AuthSession;
    recoveryCode: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [codeSavedAck, setCodeSavedAck] = useState(false);

  const change = (field: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = collect({
      firstName: checkName(values.firstName, "O nome"),
      lastName: checkName(values.lastName, "O sobrenome"),
      username: checkUsername(values.username),
      phone: checkPhone(values.phone, false),
      email: checkEmail(values.email),
      password: checkStrongPassword(values.password),
      confirmPassword: checkConfirmation(values.password, values.confirmPassword),
    });

    setErrors(problems);
    setFailure(null);

    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);

    try {
      const outcome = await registerAccountWithRecovery(values);
      if (outcome.recoveryCode) {
        setCreatedLocal({
          session: outcome.session,
          recoveryCode: outcome.recoveryCode,
        });
        setBusy(false);
        return;
      }
      enterApp(outcome.session, next);
    } catch (error) {
      const message = describeApiError(error);

      setErrors(serverFieldError(error));
      setFailure(message);
      notify.registrationFailure(message);
      setBusy(false);
    }
  }

  async function handleCopyRecoveryCode() {
    if (!createdLocal) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(createdLocal.recoveryCode);
        setCopiedCode(true);
        setCodeSavedAck(true);
        window.setTimeout(() => setCopiedCode(false), 2400);
      }
    } catch {
      // Clipboard blocked: the code remains visible for manual selection.
    }
  }

  if (createdLocal) {
    return (
      <div className="auth-form auth-recovery-box" role="region" aria-labelledby="local-recovery-code-title">
        <div className="auth-note auth-note--highlight" role="status">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <strong id="local-recovery-code-title">Guarde seu Código de Recuperação Único</strong>
            <p>
              No modo local não há envio de e-mail. Este código é exibido <strong>uma única vez</strong> e
              é a única forma de redefinir sua senha caso você a esqueça neste navegador.
            </p>
          </div>
        </div>

        <div className="auth-recovery-code-card">
          <KeyRound size={16} aria-hidden="true" />
          <code className="auth-recovery-code-value">{createdLocal.recoveryCode}</code>
          <Button type="button" variant="neutral" size="sm" onClick={() => void handleCopyRecoveryCode()}>
            {copiedCode ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copiedCode ? "Copiado!" : "Copiar código"}
          </Button>
        </div>

        <label className="auth-check">
          <input
            type="checkbox"
            checked={codeSavedAck}
            onChange={(event) => setCodeSavedAck(event.target.checked)}
          />
          <span>Já anotei este código em local seguro</span>
        </label>

        <Button
          type="button"
          variant="primary"
          fullWidth
          disabled={!codeSavedAck}
          onClick={() => enterApp(createdLocal.session, next)}
        >
          Continuar para a plataforma
        </Button>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <div className="auth-form__pair">
        <Field label="Nome" autoComplete="given-name" value={values.firstName} onChange={change("firstName")} error={errors.firstName} />
        <Field label="Sobrenome" autoComplete="family-name" value={values.lastName} onChange={change("lastName")} error={errors.lastName} />
      </div>

      <div className="auth-form__pair">
        <Field
          label="Nome de usuário"
          autoComplete="username"
          autoCapitalize="none"
          value={values.username}
          onChange={change("username")}
          error={errors.username}
        />
        <Field
          label="Telefone (opcional)"
          type="tel"
          autoComplete="tel"
          placeholder="(11) 99999-9999"
          value={values.phone}
          onChange={change("phone")}
          error={errors.phone}
        />
      </div>

      <Field
        label="E-mail"
        type="email"
        autoComplete="email"
        maxLength={MAX_EMAIL_LENGTH}
        value={values.email}
        onChange={change("email")}
        error={errors.email}
      />

      <div className="auth-form__pair">
        <div>
          <Field
            label="Senha"
            type="password"
            autoComplete="new-password"
            maxLength={MAX_PASSWORD_LENGTH}
            value={values.password}
            onChange={change("password")}
            error={errors.password}
            hint="Mínimo de 8 caracteres com letras e números."
          />
          <PasswordStrengthMeter password={values.password} />
        </div>
        <Field
          label="Confirmar senha"
          type="password"
          autoComplete="new-password"
          maxLength={MAX_PASSWORD_LENGTH}
          value={values.confirmPassword}
          onChange={change("confirmPassword")}
          error={errors.confirmPassword}
        />
      </div>

      {failure && Object.keys(errors).length === 0 && (
        <p className="auth-form__error" role="alert">
          {failure}
        </p>
      )}

      <Button type="submit" variant="primary" fullWidth disabled={busy}>
        {busy ? "Criando conta…" : "Criar conta"}
      </Button>
    </form>
  );
}
