import { useState } from "react";
import type { FormEvent } from "react";
import { describeApiError } from "../../platform/auth/authClient";
import { createBootstrapAdministrator, enterApp } from "../../platform/auth/authenticationService";
import {
  checkConfirmation,
  checkEmail,
  checkPassword,
  checkPhone,
  collect,
  serverFieldError,
} from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { notify } from "../../platform/notifications/notify";
import Button from "../ui/Button";
import Field from "./Field";

// The platform's very first administrator. It appears only while there is none,
// and the server closes it for good once one exists. The name and username are
// fixed by the platform; the person chooses how to be reached and their password,
// which is not written anywhere else.
export default function BootstrapForm({ next }: { next: string | null }) {
  const [values, setValues] = useState({ email: "", phone: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const change = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = collect({
      email: checkEmail(values.email),
      phone: checkPhone(values.phone),
      password: checkPassword(values.password),
      confirmPassword: checkConfirmation(values.password, values.confirmPassword),
    });

    setErrors(problems);
    setFailure(null);

    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);

    try {
      enterApp(await createBootstrapAdministrator(values), next);
    } catch (error) {
      const message = describeApiError(error);

      setErrors(serverFieldError(error));
      setFailure(message);
      notify.registrationFailure(message);
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="auth-note">
        Nenhum administrador existe ainda. Crie o primeiro agora: depois disso, só um administrador cria outros
        administradores.
      </p>

      <dl className="auth-identity">
        <div>
          <dt>Nome</dt>
          <dd>Gustavo Silva Brandassi dos Santos</dd>
        </div>
        <div>
          <dt>Usuário</dt>
          <dd>gustavo</dd>
        </div>
        <div>
          <dt>Papel</dt>
          <dd>Administrador</dd>
        </div>
      </dl>

      <Field label="E-mail" type="email" autoComplete="email" value={values.email} onChange={change("email")} error={errors.email} />
      <Field label="Telefone" type="tel" autoComplete="tel" value={values.phone} onChange={change("phone")} error={errors.phone} />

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
        {busy ? "Criando…" : "Criar administrador"}
      </Button>
    </form>
  );
}
