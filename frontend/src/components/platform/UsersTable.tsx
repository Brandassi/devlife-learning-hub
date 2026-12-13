import { useState } from "react";
import { fullName } from "../../platform/identity/identity";
import type { User } from "../../platform/identity/identity";
import { formatDay, formatRelative } from "../../platform/sync/format";
import { getUserCourse } from "../../services/courseService";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";

// The accounts of the platform. An account is never deleted: it is deactivated (after a confirmation that names the
// person and the e-mail) and can be reactivated. Nobody can deactivate their own account.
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
  const [deactivating, setDeactivating] = useState<User | null>(null);

  return (
    <>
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
                    <span className="chip" data-role={user.role}>
                      {roleLabels[user.role]}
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
                        ) : (
                          <Button size="sm" onClick={() => setDeactivating(user)} disabled={busyId === user.id}>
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

      {deactivating && (
        <div className="course-modal-overlay" role="presentation">
          <button
            type="button"
            className="course-modal-backdrop"
            aria-label="Fechar confirmação"
            onClick={() => setDeactivating(null)}
          />
          <div className="course-modal" role="dialog" aria-modal="true" aria-labelledby="deactivate-user-dialog-title">
            <header className="course-modal__header">
              <div>
                <span className="eyebrow">Confirmação</span>
                <h2 id="deactivate-user-dialog-title" className="course-modal__title">
                  Desativar usuário
                </h2>
              </div>
            </header>

            <p className="page-subtitle" style={{ marginBottom: "20px", fontSize: "15px" }}>
              Desativar <strong>{fullName(deactivating)}</strong> ({deactivating.email})? A pessoa deixa de conseguir entrar e, se
              estiver com a sessão aberta, é desconectada. Os dados são mantidos e a conta pode ser reativada depois.
            </p>

            <div className="course-modal__actions">
              <Button type="button" variant="neutral" onClick={() => setDeactivating(null)}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busyId === deactivating.id}
                onClick={() => {
                  const target = deactivating;

                  setDeactivating(null);
                  onDisable(target);
                }}
              >
                Desativar conta
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
