import { Check, Copy, KeyRound, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { persistenceConfig } from "../../persistence/config";
import { describeApiError } from "../../platform/auth/authClient";
import {
  checkConfirmation,
  checkEmail,
  checkStrongPassword,
  collect,
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
  type FieldErrors,
} from "../../platform/auth/formRules";
import {
  getRecoveryCooldownRemaining,
  PASSWORD_RECOVERY_AVAILABLE,
  PASSWORD_RECOVERY_MESSAGE,
  passwordRecovery,
} from "../../platform/auth/passwordRecovery";
import Button from "../ui/Button";
import Field from "./Field";
import PasswordStrengthMeter from "./PasswordStrengthMeter";

// Password recovery screen:
//   - Firebase mode: neutral anti-enumeration reset e-mail with 60s visual cooldown.
//   - Local mode: one-time 128-bit recovery code reset (issuing a rotated code) + explicit demo reset.
export default function ForgotPasswordPanel({ onDone }: { onDone?: () => void }) {
  const isLocal = persistenceConfig.mode === "local";
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(() => getRecoveryCooldownRemaining());

  const [localIdentifier, setLocalIdentifier] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localErrors, setLocalErrors] = useState<FieldErrors>({});
  const [rotatedCode, setRotatedCode] = useState<string | null>(null);
  const [copiedRotated, setCopiedRotated] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      const next = getRecoveryCooldownRemaining();
      setCooldown(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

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
      setCooldown(getRecoveryCooldownRemaining());
    } catch (failure) {
      setSent(false);
      setError(describeApiError(failure));
      setCooldown(getRecoveryCooldownRemaining());
    } finally {
      setBusy(false);
    }
  }

  async function submitLocalRecovery(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const problems = collect({
      identifier: localIdentifier.trim() ? null : "Informe seu usuário ou e-mail.",
      recoveryCode: recoveryCode.trim() ? null : "Informe o Código de Recuperação.",
      password: checkStrongPassword(newPassword),
      confirmPassword: checkConfirmation(newPassword, confirmPassword),
    });

    setLocalErrors(problems);
    setError(null);
    setDemoNotice(null);
    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);
    try {
      const outcome = await passwordRecovery.resetLocalWithCode(
        localIdentifier.trim(),
        recoveryCode,
        newPassword,
      );
      setRotatedCode(outcome.rotatedRecoveryCode);
    } catch (failure) {
      setError(describeApiError(failure));
    } finally {
      setRecoveryCode("");
      setNewPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  }

  function handleRestoreDemoAccounts() {
    try {
      passwordRecovery.resetLocalDemoAccounts();
      setError(null);
      setDemoNotice(
        "As contas de demonstração (brandassi, estudante e gestor) voltaram à senha padrão devlife.",
      );
    } catch (failure) {
      setError(describeApiError(failure));
    }
  }

  async function handleCopyRotatedCode() {
    if (!rotatedCode) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rotatedCode);
        setCopiedRotated(true);
        window.setTimeout(() => setCopiedRotated(false), 2400);
      }
    } catch {
      // Clipboard blocked: the rotated code remains visible on screen.
    }
  }

  if (isLocal && rotatedCode) {
    return (
      <div className="auth-form auth-recovery-box" role="region" aria-labelledby="rotated-recovery-title">
        <div className="auth-note auth-note--highlight" role="status">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <strong id="rotated-recovery-title">Senha redefinida! Salve seu novo código único</strong>
            <p>
              O código anterior foi invalidado. Guarde este novo Código de Recuperação para futuras
              redefinições neste navegador.
            </p>
          </div>
        </div>

        <div className="auth-recovery-code-card">
          <KeyRound size={16} aria-hidden="true" />
          <code className="auth-recovery-code-value">{rotatedCode}</code>
          <Button type="button" variant="neutral" size="sm" onClick={() => void handleCopyRotatedCode()}>
            {copiedRotated ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copiedRotated ? "Copiado!" : "Copiar código"}
          </Button>
        </div>

        {onDone && (
          <Button type="button" variant="primary" fullWidth onClick={onDone}>
            Ir para o login com a nova senha
          </Button>
        )}
      </div>
    );
  }

  if (isLocal) {
    return (
      <div className="auth-form">
        <form className="auth-form" onSubmit={submitLocalRecovery} noValidate>
          <p className="auth-note" role="status">
            {PASSWORD_RECOVERY_MESSAGE}
          </p>

          <Field
            label="Usuário ou e-mail"
            autoComplete="username"
            maxLength={MAX_EMAIL_LENGTH}
            placeholder="seu.usuario ou voce@exemplo.com"
            value={localIdentifier}
            onChange={(event) => {
              setLocalIdentifier(event.target.value);
              if (localErrors.identifier) setLocalErrors((prev) => ({ ...prev, identifier: "" }));
            }}
            error={localErrors.identifier || undefined}
          />

          <Field
            label="Código de Recuperação Único"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            value={recoveryCode}
            onChange={(event) => {
              setRecoveryCode(event.target.value);
              if (localErrors.recoveryCode) setLocalErrors((prev) => ({ ...prev, recoveryCode: "" }));
            }}
            error={localErrors.recoveryCode || undefined}
          />

          <div className="auth-form__pair">
            <div>
              <Field
                label="Nova senha"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (localErrors.password) setLocalErrors((prev) => ({ ...prev, password: "" }));
                }}
                error={localErrors.password || undefined}
              />
              <PasswordStrengthMeter password={newPassword} />
            </div>

            <Field
              label="Confirmar nova senha"
              type="password"
              autoComplete="new-password"
              maxLength={MAX_PASSWORD_LENGTH}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                if (localErrors.confirmPassword) {
                  setLocalErrors((prev) => ({ ...prev, confirmPassword: "" }));
                }
              }}
              error={localErrors.confirmPassword || undefined}
            />
          </div>

          {error && (
            <p className="auth-form__error" role="alert">
              {error}
            </p>
          )}

          {demoNotice && (
            <p className="auth-note auth-note--success" role="status">
              {demoNotice}
            </p>
          )}

          <Button type="submit" variant="primary" fullWidth disabled={busy}>
            {busy ? "Redefinindo senha…" : "Redefinir senha com código"}
          </Button>
        </form>

        <div className="auth-demo-reset">
          <Button type="button" variant="neutral" size="sm" fullWidth onClick={handleRestoreDemoAccounts}>
            <RotateCcw size={14} aria-hidden="true" />
            Restaurar senha padrão das contas de demonstração
          </Button>
        </div>
      </div>
    );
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

      <Button
        type="submit"
        variant="primary"
        fullWidth
        disabled={!PASSWORD_RECOVERY_AVAILABLE || busy || cooldown > 0}
      >
        {busy
          ? "Enviando…"
          : cooldown > 0
            ? `Reenviar em ${cooldown}s`
            : "Enviar instruções"}
      </Button>
    </form>
  );
}
