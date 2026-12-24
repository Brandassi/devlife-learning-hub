import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import PlatformHeader from "../../components/platform/PlatformHeader";
import UserForm from "../../components/platform/UserForm";
import UsersTable from "../../components/platform/UsersTable";
import Card from "../../components/ui/Card";
import { useAuth } from "../../hooks/useAuth";
import { useNow } from "../../hooks/useNow";
import { deactivateUser, listUsers, reactivateUser, reportUserFailure } from "../../platform/auth/userService";
import type { UserFilters } from "../../platform/auth/userService";
import type { User } from "../../platform/identity/identity";
import { getCourses } from "../../services/courseService";

// The accounts of the platform: find, edit, deactivate and reactivate. People create their own account (always as a
// student, on the sign-in page) and nobody deletes one. What a user may do here is checked by the server on every
// call; the screen only offers what the server would allow.
export default function Users() {
  const { session } = useAuth();
  const nowMs = useNow();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Pick<UserFilters, "role" | "status" | "courseId">>({
    role: "",
    status: "",
    courseId: "",
  });
  const availableCourses = getCourses();
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<User | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // The search waits for a pause in typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 250);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let current = true;

    listUsers({ search: query, ...filters }).then(
      (list) => {
        if (current) {
          setUsers(list);
          setError(null);
        }
      },
      (failure: unknown) => {
        if (current) {
          setError(reportUserFailure(failure));
        }
      },
    );

    return () => {
      current = false;
    };
  }, [query, filters, revision]);

  const reload = () => setRevision((value) => value + 1);

  async function change(user: User, action: (id: string) => Promise<unknown>) {
    setBusyId(user.id);

    try {
      await action(user.id);
      reload();
    } catch (failure) {
      reportUserFailure(failure);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Usuários"
        subtitle="Quem tem acesso à Devlife. Contas não são excluídas: uma pessoa é desativada e pode ser reativada."
      />

      <p className="auth-note" role="note" data-testid="users-signup-note">
        Novos colaboradores se cadastram sozinhos em <strong>Criar conta</strong>, na tela de entrada. Depois do cadastro, ajuste o papel e a trilha aqui.
      </p>

      {panel && (
        <Card>
          <UserForm
            key={panel.id}
            editing={panel}
            onCancel={() => setPanel(null)}
            onDone={() => {
              setPanel(null);
              reload();
            }}
          />
        </Card>
      )}

      <div className="users-toolbar">
        <div className="users-search">
          <Search size={16} strokeWidth={1.6} aria-hidden="true" />
          <label className="visually-hidden" htmlFor="users-search">
            Buscar usuários
          </label>
          <input
            id="users-search"
            type="search"
            placeholder="Buscar por nome, usuário ou e-mail"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <label className="visually-hidden" htmlFor="users-course">
          Filtrar por trilha
        </label>
        <select
          id="users-course"
          className="users-select"
          value={filters.courseId ?? ""}
          onChange={(event) => setFilters((current) => ({ ...current, courseId: event.target.value }))}
        >
          <option value="">Todas as trilhas</option>
          {availableCourses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
            </option>
          ))}
        </select>

        <label className="visually-hidden" htmlFor="users-status">
          Filtrar por status
        </label>
        <select
          id="users-status"
          className="users-select"
          value={filters.status}
          onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value as UserFilters["status"] }))}
        >
          <option value="">Todos os status</option>
          <option value="ACTIVE">Ativos</option>
          <option value="DISABLED">Desativados</option>
        </select>
      </div>

      {error && (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      )}

      {users === null && !error && <p className="study-section__empty">Carregando usuários…</p>}

      {users !== null && users.length === 0 && (
        <p className="study-section__empty">Nenhum usuário encontrado com esses filtros.</p>
      )}

      {users !== null && users.length > 0 && (
        <UsersTable
          users={users}
          currentUserId={session.userId}
          nowMs={nowMs}
          busyId={busyId}
          onEdit={setPanel}
          onDisable={(user) => void change(user, deactivateUser)}
          onActivate={(user) => void change(user, reactivateUser)}
        />
      )}
    </div>
  );
}
