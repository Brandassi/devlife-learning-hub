import { AlertTriangle, CheckCircle2, KeyRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { describeApiError } from "../../platform/auth/authClient";
import {
  checkConfirmation,
  checkStrongPassword,
  collect,
  MAX_PASSWORD_LENGTH,
  type FieldErrors,
} from "../../platform/auth/formRules";
import { passwordRecovery } from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";
import PasswordStrengthMeter from "./PasswordStrengthMeter";

interface ResetPasswordConfirmPanelProps {
  oobCode: string;
  onRequestNewLink: () => void;
  onCompleted: () => void;
}

export default function ResetPasswordConfirmPanel({
  oobCode,
  onRequestNewLink,
  onCompleted,
}: ResetPasswordConfirmPanelProps) {
  const [status, setStatus] = useState<"verifying" | "ready" | "invalid">("verifying");
  const [accountEmail, setAccountEmail] = useState("");
  const [invalidMessage, setInvalidMessage] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    passwordRecovery
      .verifyCode(oobCode)
      .then((email) => {
        if (!active) return;
        setAccountEmail(email);
        setStatus("ready");
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setInvalidMessage(describeApiError(failure));
        setStatus("invalid");
      });

    return () => {
      active = false;
    };
  }, [oobCode]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || status !== "ready") return;

    const problems = collect({
      password: checkStrongPassword(password),
      confirmPassword: checkConfirmation(password, confirmPassword),
    });

    setErrors(problems);
    setSubmitError(null);
    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);
    try {
      await passwordRecovery.confirmReset(oobCode, password);
      onCompleted();
    } catch (failure) {
      setSubmitError(describeApiError(failure));
    } finally {
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  }

  if (status === "verifying") {
    return (
      <div className="auth-note" role="status" aria-live="polite">
        Validando código de segurança do link de recuperação…
      </div>
    );
  }

  if (status === "invalid") {
    return (
      <div className="auth-form">
        <div className="auth-form__error auth-reset-invalid" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>Link inválido ou expirado</strong>
            <p>{invalidMessage || "Este link de redefinição não pode mais ser utilizado."}</p>
          </div>
        </div>

        <Button type="button" variant="primary" fullWidth onClick={onRequestNewLink}>
          Solicitar novo link de recuperação
        </Button>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <p className="auth-note" role="status">
        <CheckCircle2 size={16} aria-hidden="true" />{" "}
        {accountEmail ? (
          <>
            Link validado para <strong>{accountEmail}</strong>. Escolha sua nova senha abaixo.
          </>
        ) : (
          "Link validado. Escolha sua nova senha abaixo."
        )}
      </p>

      <div>
        <Field
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          maxLength={MAX_PASSWORD_LENGTH}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((prev) => ({ ...prev, password: "" }));
          }}
          error={errors.password || undefined}
          autoFocus
        />
        <PasswordStrengthMeter password={password} />
      </div>

      <Field
        label="Confirmar nova senha"
        type="password"
        autoComplete="new-password"
        maxLength={MAX_PASSWORD_LENGTH}
        value={confirmPassword}
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: "" }));
        }}
        error={errors.confirmPassword || undefined}
      />

      {submitError && (
        <p className="auth-form__error" role="alert">
          {submitError}
        </p>
      )}

      <Button type="submit" variant="primary" fullWidth disabled={busy}>
        <KeyRound size={16} aria-hidden="true" />
        {busy ? "Salvando nova senha…" : "Salvar nova senha"}
      </Button>
    </form>
  );
}
