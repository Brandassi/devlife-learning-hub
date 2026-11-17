import { useState } from "react";
import { fullName } from "../../platform/identity/identity";
import type { User } from "../../platform/identity/identity";
import { formatDay, formatRelative } from "../../platform/sync/format";
import { getUserCourse } from "../../services/courseService";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";

// The accounts, one row each. There is no delete: a person is disabled (and
// cannot sign in) or activated again. On a narrow screen each row becomes a card.
export default function UsersTable({
  users,
  currentUserId,
  nowMs,
  busyId,
  onEdit,
  onDisable,
  onActivate,
}: {
  users: User[];
  currentUserId: string;
  nowMs: number;
  busyId: string | null;
  onEdit: (user: User) => void;
  onDisable: (user: User) => void;
  onActivate: (user: User) => void;
}) {
  // Disabling asks once more, in place, because it ends the person's sessions.
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div className="users-scroll">
      <table className="users-table">
        <thead>
          <tr>
            <th scope="col">Pessoa</th>
            <th scope="col">Papel</th>
            <th scope="col">Trilhas</th>
            <th scope="col">Status</th>
            <th scope="col">Último acesso</th>
            <th scope="col">
              <span className="visually-hidden">Ações</span>
            </th>
          </tr>
        </thead>

        <tbody>
          {users.map((user) => {
            const self = user.id === currentUserId;
            const disabled = user.status === "DISABLED";

            return (
              <tr key={user.id} data-disabled={disabled ? "true" : undefined}>
                <td data-label="Pessoa">
                  <span className="users-table__name">
                    {fullName(user)}
                    {self && <span className="chip">Você</span>}
                  </span>
                  <span className="users-table__meta">
                    @{user.username} · {user.email}
                  </span>
                </td>

                <td data-label="Papel">
                  <span className="chip" data-role="ADMIN">
                    {roleLabels.ADMIN}
                  </span>
                </td>

                <td data-label="Trilhas">
                  <span className="chip">{getUserCourse(user.id, user.courseId).title}</span>
                </td>

                <td data-label="Status">
                  <span className="users-status" data-status={user.status}>
                    <span className="users-status__dot" aria-hidden="true" />
                    {disabled ? "Desativado" : "Ativo"}
                  </span>
                </td>

                <td data-label="Último acesso">
                  {user.lastLoginAt ? (
                    <span title={formatDay(user.lastLoginAt)}>{formatRelative(user.lastLoginAt, nowMs)}</span>
                  ) : (
                    "Nunca entrou"
                  )}
                </td>

                <td className="users-table__actions">
                  <div className="users-table__buttons">
                  <Button size="sm" onClick={() => onEdit(user)} disabled={busyId === user.id}>
                    Editar
                  </Button>

                  {!self &&
                    (disabled ? (
                      <Button size="sm" onClick={() => onActivate(user)} disabled={busyId === user.id}>
                        Reativar
                      </Button>
                    ) : confirming === user.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busyId === user.id}
                          onClick={() => {
                            setConfirming(null);
                            onDisable(user);
                          }}
                        >
                          Confirmar
                        </Button>
                        <Button size="sm" onClick={() => setConfirming(null)}>
                          Cancelar
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => setConfirming(user.id)} disabled={busyId === user.id}>
                        Desativar
                      </Button>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
