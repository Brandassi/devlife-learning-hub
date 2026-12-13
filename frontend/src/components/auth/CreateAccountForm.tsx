import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { persistenceConfig } from "../../persistence/config";
import { describeApiError } from "../../platform/auth/authClient";
import { enterApp, registerAccount } from "../../platform/auth/authenticationService";
import {
  checkConfirmation,
  checkEmail,
  checkName,
  checkPassword,
  checkOptionalPhone,
  checkPhone,
  checkUsername,
  collect,
  serverFieldError,
} from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { notify } from "../../platform/notifications/notify";
import Button from "../ui/Button";
import Field from "./Field";
import { useFocusOnFailure } from "./focusFirstProblem";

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
  // On Firebase the phone is optional; the Java server still asks for it.
  const phoneOptional = persistenceConfig.mode === "firebase";
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useFocusOnFailure(form, attempt);

  const change = (field: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = collect({
      firstName: checkName(values.firstName, "O nome"),
      lastName: checkName(values.lastName, "O sobrenome"),
      username: checkUsername(values.username),
      phone: phoneOptional ? checkOptionalPhone(values.phone) : checkPhone(values.phone),
      email: checkEmail(values.email),
      password: checkPassword(values.password),
      confirmPassword: checkConfirmation(values.password, values.confirmPassword),
    });

    setErrors(problems);
    setFailure(null);

    if (Object.keys(problems).length > 0) {
      setAttempt((value) => value + 1);

      return;
    }

    setBusy(true);

    try {
      enterApp(await registerAccount(values), next);
    } catch (error) {
      const message = describeApiError(error);

      setErrors(serverFieldError(error));
      setFailure(message);
      notify.registrationFailure(message);
      setAttempt((value) => value + 1);
      setBusy(false);
    }
  }

  return (
    <form ref={form} className="auth-form" onSubmit={submit} noValidate>
      <div className="auth-form__pair">
        <Field label="Nome" autoComplete="given-name" value={values.firstName} onChange={change("firstName")} error={errors.firstName} />
        <Field label="Sobrenome" autoComplete="family-name" value={values.lastName} onChange={change("lastName")} error={errors.lastName} />
      </div>

      <div className="auth-form__pair">
        <Field
          label="Nome de usuário"
          autoComplete="nickname"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={values.username}
          onChange={change("username")}
          error={errors.username}
        />
        <Field
          label={phoneOptional ? "Telefone (opcional)" : "Telefone"}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={values.phone}
          onChange={change("phone")}
          error={errors.phone}
          hint={phoneOptional ? "Só se quiser ser contatado(a). Pode deixar em branco." : undefined}
        />
      </div>

      <Field
        label="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={values.email}
        onChange={change("email")}
        error={errors.email}
        hint="Este e-mail será o seu usuário de login."
      />

      <div className="auth-form__pair">
        <Field
          label="Senha"
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={change("password")}
          error={errors.password}
          hint="Pelo menos 8 caracteres."
        />
        <Field
          label="Confirmar senha"
          type="password"
          autoComplete="new-password"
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
