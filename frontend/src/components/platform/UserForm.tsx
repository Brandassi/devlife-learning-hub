import { useState } from "react";
import type { FormEvent } from "react";
import { checkName, checkOptionalPhone, collect, serverFieldError } from "../../platform/auth/formRules";
import type { FieldErrors } from "../../platform/auth/formRules";
import { reportUserFailure, updateUser } from "../../platform/auth/userService";
import type { User } from "../../platform/identity/identity";
import { getCourses, getUserCourseId } from "../../services/courseService";
import Field from "../auth/Field";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";

// Edits an existing account: name, phone, role and track. There is no way to create an account here (people sign
// themselves up) and the e-mail and the password are not changed by anybody else (see docs/firebase.md).
export default function UserForm({
  editing,
  onDone,
  onCancel,
}: {
  editing: User;
  onDone: (user: User) => void;
  onCancel: () => void;
}) {
  const availableCourses = getCourses();
  const [values, setValues] = useState({
    firstName: editing.firstName,
    lastName: editing.lastName,
    phone: editing.phone,
    role: editing.role,
    courseId: getUserCourseId(editing.id, editing.courseId),
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();

    const problems = collect({
      firstName: checkName(values.firstName, "O nome"),
      lastName: checkName(values.lastName, "O sobrenome"),
      phone: checkOptionalPhone(values.phone),
    });

    setErrors(problems);
    setFailure(null);

    if (Object.keys(problems).length > 0) {
      return;
    }

    setBusy(true);

    try {
      onDone(await updateUser(editing.id, values));
    } catch (error) {
      setErrors(serverFieldError(error));
      setFailure(reportUserFailure(error));
      setBusy(false);
    }
  }

  return (
    <form className="user-form" onSubmit={submit} noValidate aria-label="Editar usuário">
      <h3 className="card-title">Editar {editing.firstName}</h3>

      <div className="user-form__grid">
        <Field label="Nome" value={values.firstName} onChange={change("firstName")} error={errors.firstName} />
        <Field label="Sobrenome" value={values.lastName} onChange={change("lastName")} error={errors.lastName} />
        <Field label="Nome de usuário" value={editing.username} disabled readOnly hint="O nome de usuário não muda." />
        <Field label="Telefone" type="tel" autoComplete="off" value={values.phone} onChange={change("phone")} error={errors.phone} />
        <Field label="E-mail" type="email" value={editing.email} disabled readOnly hint="O e-mail é o login da conta e não muda aqui." />

        <div className="field">
          <label className="field__label" htmlFor="user-role">
            Papel / Perfil de Acesso
          </label>
          <select id="user-role" className="field__input field__select" value={values.role} onChange={change("role")}>
            <option value="STUDENT">{roleLabels.STUDENT}</option>
            <option value="MODERATOR">{roleLabels.MODERATOR}</option>
            <option value="MANAGER">{roleLabels.MANAGER}</option>
            <option value="ADMIN">{roleLabels.ADMIN}</option>
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="user-course">
            Trilha de Formação
          </label>
          <select id="user-course" className="field__input field__select" value={values.courseId} onChange={change("courseId")}>
            {availableCourses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="field__hint">A senha de cada pessoa é trocada por ela mesma em Minha conta → Segurança ou em “Esqueci minha senha”.</p>

      {failure && Object.keys(errors).length === 0 && (
        <p className="auth-form__error" role="alert">
          {failure}
        </p>
      )}

      <div className="user-form__actions">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Salvando…" : "Salvar alterações"}
        </Button>
        <Button type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
