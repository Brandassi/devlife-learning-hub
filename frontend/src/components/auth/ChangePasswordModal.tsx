import { CheckCircle2, KeyRound, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { ApiError, describeApiError } from "../../platform/auth/authClient";
import { changePassword } from "../../platform/auth/authenticationService";
import {
  checkConfirmation,
  checkStrongPassword,
  collect,
  MAX_PASSWORD_LENGTH,
  type FieldErrors,
} from "../../platform/auth/formRules";
import Button from "../ui/Button";
import Field from "./Field";
import PasswordStrengthMeter from "./PasswordStrengthMeter";

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function resetSensitiveFields() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  function handleClose() {
    if (busy) return;
    resetSensitiveFields();
    setErrors({});
    setSubmitError(null);
    onClose();
  }

  useDialogFocus(dialogRef, handleClose, open);

  if (!open || typeof document === "undefined") {
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const problems = collect({
      currentPassword: currentPassword ? null : "Informe sua senha atual.",
      newPassword:
        newPassword === currentPassword && currentPassword
          ? "A nova senha deve ser diferente da senha atual."
          : checkStrongPassword(newPassword),
      confirmPassword: checkConfirmation(newPassword, confirmPassword),
    });

    setErrors(problems);
    setSubmitError(null);
    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);
    let succeeded = false;
    try {
      await changePassword(currentPassword, newPassword);
      succeeded = true;
      toast.success("Senha atualizada com sucesso", {
        description: "Sua conta já está protegida com a nova senha.",
      });
    } catch (failure) {
      if (failure instanceof ApiError && failure.field) {
        setErrors({ [failure.field]: failure.message });
      } else {
        setSubmitError(describeApiError(failure));
      }
    } finally {
      resetSensitiveFields();
      setBusy(false);
    }

    if (succeeded) {
      setErrors({});
      setSubmitError(null);
      onClose();
    }
  }

  return createPortal(
    <div className="course-modal-overlay" role="presentation">
      <div className="course-modal-backdrop" aria-hidden="true" onClick={handleClose} />
      <section
        ref={dialogRef}
        className="course-modal auth-change-password-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-change-password-title"
        tabIndex={-1}
      >
        <header className="course-modal__header">
          <div>
            <span className="eyebrow">Segurança da Conta</span>
            <h2 id="account-change-password-title" className="course-modal__title">
              Alterar senha
            </h2>
          </div>
          <button
            type="button"
            className="course-modal__close"
            onClick={handleClose}
            aria-label="Fechar"
            disabled={busy}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <p className="auth-note">
            Por segurança, confirme sua senha atual antes de definir a nova credencial.
          </p>

          <Field
            label="Senha atual"
            type="password"
            autoComplete="current-password"
            maxLength={MAX_PASSWORD_LENGTH}
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              if (errors.currentPassword) {
                setErrors((prev) => ({ ...prev, currentPassword: "" }));
              }
            }}
            error={errors.currentPassword || undefined}
            autoFocus
          />

          <div>
            <Field
              label="Nova senha"
              type="password"
              autoComplete="new-password"
              maxLength={MAX_PASSWORD_LENGTH}
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                if (errors.newPassword) {
                  setErrors((prev) => ({ ...prev, newPassword: "" }));
                }
              }}
              error={errors.newPassword || undefined}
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
              if (errors.confirmPassword) {
                setErrors((prev) => ({ ...prev, confirmPassword: "" }));
              }
            }}
            error={errors.confirmPassword || undefined}
          />

          {submitError && (
            <p className="auth-form__error" role="alert">
              {submitError}
            </p>
          )}

          <div className="course-modal__actions">
            <Button type="button" variant="neutral" onClick={handleClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? (
                "Atualizando…"
              ) : (
                <>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <KeyRound size={14} aria-hidden="true" />
                  Salvar nova senha
                </>
              )}
            </Button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
