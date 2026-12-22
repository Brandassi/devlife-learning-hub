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
import {
  DEFAULT_COURSE_ID,
  getCourses,
  getUserCourseId,
  isLearningPathAvailable,
} from "../../services/courseService";
import Field from "../auth/Field";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";
import { isFirebaseMode } from "../../persistence/config";

export default function UserForm({
  editing,
  onDone,
  onCancel,
}: {
  editing: User | null;
  canCreateAdministrator?: boolean;
  onDone: (user: User) => void;
  onCancel: () => void;
}) {
  const initialRole: UserRole = editing?.role ?? "STUDENT";
  const firebase = isFirebaseMode();
  const availableCourses = getCourses();
  const initialCourseId = editing
    ? getUserCourseId(editing.id, editing.courseId)
    : DEFAULT_COURSE_ID;

  const [values, setValues] = useState({
    firstName: editing?.firstName ?? "",
    lastName: editing?.lastName ?? "",
    username: editing?.username ?? "",
    phone: editing?.phone ?? "",
    email: editing?.email ?? "",
    role: initialRole,
    courseId: initialCourseId,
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

    const changingPassword = !firebase && (editing === null || values.password.trim() !== "" || values.confirmPassword.trim() !== "");
    const problems = collect({
      firstName: checkName(values.firstName, "O nome"),
      lastName: checkName(values.lastName, "O sobrenome"),
      username: editing ? null : checkUsername(values.username),
      phone: checkPhone(values.phone),
      email: checkEmail(values.email),
      password: changingPassword ? checkPassword(values.password) : null,
      confirmPassword: changingPassword ? checkConfirmation(values.password, values.confirmPassword) : null,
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
            courseId: values.courseId,
            role: values.role,
            ...(changingPassword && values.password === values.confirmPassword
              ? { password: values.password, confirmPassword: values.confirmPassword }
              : {}),
          })
        : await createUser({ ...values, role: values.role, courseId: values.courseId });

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
          autoComplete="off"
          value={values.username}
          onChange={change("username")}
          error={errors.username}
          disabled={editing !== null}
          hint={editing ? "O nome de usuário não muda." : undefined}
        />
        <Field label="Telefone" type="tel" autoComplete="off" value={values.phone} onChange={change("phone")} error={errors.phone} />
        <Field label="E-mail" type="email" autoComplete="off" value={values.email} onChange={change("email")} error={errors.email}
          disabled={firebase} hint={firebase ? "O e-mail de acesso é gerenciado pelo Firebase." : undefined} />

        <div className="field">
          <label className="field__label" htmlFor="user-role">
            Papel / Perfil de Acesso
          </label>
          <select
            id="user-role"
            className="field__input field__select"
            value={values.role}
            onChange={change("role")}
          >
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
          <select
            id="user-course"
            className="field__input field__select"
            value={values.courseId}
            onChange={change("courseId")}
          >
            {availableCourses.map((course) => (
              <option
                key={course.id}
                value={course.id}
                disabled={!isLearningPathAvailable(course)}
              >
                {isLearningPathAvailable(course) ? course.title : `${course.title} · Em breve`}
              </option>
            ))}
          </select>
        </div>

        {!firebase && <Field
          label={editing ? "Nova senha (opcional)" : "Senha"}
          type="password"
          autoComplete="new-password"
          value={values.password}
          onChange={change("password")}
          error={errors.password}
          hint={editing ? "Deixe em branco para manter. Trocar a senha encerra as sessões da pessoa." : "Pelo menos 8 caracteres."}
        />}
        {!firebase && <Field
          label="Confirmar senha"
          type="password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={change("confirmPassword")}
          error={errors.confirmPassword}
        />}
      </div>

      {firebase && <p>Para alterar a senha, a pessoa deve usar “Esqueci minha senha” na tela de entrada.</p>}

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
