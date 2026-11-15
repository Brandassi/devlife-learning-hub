import { useState } from "react";
import type { FormEvent } from "react";
import {
  checkConfirmation,
  checkEmail,
  checkName,
  checkPassword,
  checkPhone,
  checkUsername,
  collect,
  serverFieldError,
} from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { createUser, reportUserFailure, updateUser } from "../../platform/auth/userService";
import type { User, UserRole } from "../../platform/identity/identity";
import Field from "../auth/Field";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";

// Creates an account, or edits one. Everything is validated again by the server,
// which also decides whether this person may make an administrator.
export default function UserForm({
  editing,
  canCreateAdministrator,
  onDone,
  onCancel,
}: {
  // The user being edited; null creates a new one.
  editing: User | null;
  canCreateAdministrator: boolean;
  onDone: (user: User) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState({
    firstName: editing?.firstName ?? "",
    lastName: editing?.lastName ?? "",
    username: editing?.username ?? "",
    phone: editing?.phone ?? "",
    email: editing?.email ?? "",
    role: (editing?.role ?? "STUDENT") as UserRole,
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    // Editing leaves the password alone unless a new one is typed.
    const password = editing === null || values.password !== "" || values.confirmPassword !== "";
    const problems = collect({
      firstName: checkName(values.firstName, "O nome"),
      lastName: checkName(values.lastName, "O sobrenome"),
      username: editing ? null : checkUsername(values.username),
      phone: checkPhone(values.phone),
      email: checkEmail(values.email),
      password: password ? checkPassword(values.password) : null,
      confirmPassword: password ? checkConfirmation(values.password, values.confirmPassword) : null,
    });

    setErrors(problems);
    setFailure(null);

    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);

    try {
      const saved = editing
        ? await updateUser(editing.id, {
            firstName: values.firstName,
            lastName: values.lastName,
            phone: values.phone,
            email: values.email,
            ...(values.role !== editing.role ? { role: values.role } : {}),
            ...(values.password ? { password: values.password } : {}),
          })
        : await createUser(values);

      onDone(saved);
    } catch (error) {
      setErrors(serverFieldError(error));
      setFailure(reportUserFailure(error));
      setBusy(false);
    }
  }

  return (
    <form className="user-form" onSubmit={submit} noValidate aria-label={editing ? "Editar usuário" : "Novo usuário"}>
      <h3 className="card-title">{editing ? `Editar ${editing.firstName}` : "Novo usuário"}</h3>

      <div className="user-form__grid">
        <Field label="Nome" value={values.firstName} onChange={change("firstName")} error={errors.firstName} />
        <Field label="Sobrenome" value={values.lastName} onChange={change("lastName")} error={errors.lastName} />
        <Field
          label="Nome de usuário"
          autoCapitalize="none"
          value={values.username}
          onChange={change("username")}
          error={errors.username}
          disabled={editing !== null}
          hint={editing ? "O nome de usuário não muda." : undefined}
        />
        <Field label="Telefone" type="tel" value={values.phone} onChange={change("phone")} error={errors.phone} />
        <Field label="E-mail" type="email" value={values.email} onChange={change("email")} error={errors.email} />

        <div className="field">
          <label className="field__label" htmlFor="user-role">
            Papel
          </label>
          <select
            id="user-role"
            className="field__input field__select"
            value={values.role}
            onChange={change("role")}
            disabled={editing !== null && !canCreateAdministrator}
          >
            <option value="STUDENT">{roleLabels.STUDENT}</option>
            <option value="MODERATOR">{roleLabels.MODERATOR}</option>
            {(canCreateAdministrator || values.role === "ADMIN") && <option value="ADMIN">{roleLabels.ADMIN}</option>}
          </select>
        </div>

        <Field
          label={editing ? "Nova senha (opcional)" : "Senha"}
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={change("password")}
          error={errors.password}
          hint={editing ? "Deixe em branco para manter. Trocar a senha encerra as sessões da pessoa." : "Pelo menos 8 caracteres."}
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

      <div className="user-form__actions">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Salvando…" : editing ? "Salvar alterações" : "Criar usuário"}
        </Button>
        <Button type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
