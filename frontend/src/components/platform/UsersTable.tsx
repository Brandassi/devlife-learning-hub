import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { fullName } from "../../platform/identity/identity";
import type { User } from "../../platform/identity/identity";
import { formatDay, formatRelative } from "../../platform/sync/format";
import { getUserCourse } from "../../services/courseService";
import Button from "../ui/Button";
import { roleLabels } from "./permissionLabels";

export default function UsersTable({
  users,
  currentUserId,
  nowMs,
  busyId,
  canDelete,
  onEdit,
  onDisable,
  onActivate,
  onDelete,
}: {
  users: User[];
  currentUserId: string;
  nowMs: number;
  busyId: string | null;
  canDelete: boolean;
  onEdit: (user: User) => void;
  onDisable: (user: User) => void;
  onActivate: (user: User) => void;
  onDelete: (user: User) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(deleteDialogRef, () => setDeletingUser(null), deletingUser !== null);

  return (
    <>
      <div className="users-scroll" role="region" aria-label="Tabela de usuários com rolagem horizontal" tabIndex={0}>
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
              const displayRole = user.role;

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
                    <span className="chip" data-role={displayRole}>
                      {roleLabels[displayRole]}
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

                      {!self && canDelete && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busyId === user.id}
                          aria-label={`Excluir ${fullName(user)}`}
                          title={`Excluir ${fullName(user)}`}
                          onClick={() => setDeletingUser(user)}
                        >
                          <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                          Excluir
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {deletingUser && (
        <div className="course-modal-overlay" role="presentation">
          <button
            type="button"
            className="course-modal-backdrop"
            aria-label="Fechar confirmação"
            onClick={() => setDeletingUser(null)}
          />
          <div
            ref={deleteDialogRef}
            className="course-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-dialog-title"
            tabIndex={-1}
          >
            <header className="course-modal__header">
              <div>
                <span className="eyebrow">Confirmação de Exclusão</span>
                <h2 id="delete-user-dialog-title" className="course-modal__title">
                  Excluir usuário
                </h2>
              </div>
            </header>

            <p className="page-subtitle" style={{ marginBottom: "20px", fontSize: "15px" }}>
              Tem certeza que deseja excluir o usuário <strong>{fullName(deletingUser)}</strong>? Esta ação não pode ser desfeita.
            </p>

            <div className="course-modal__actions">
              <Button type="button" variant="neutral" onClick={() => setDeletingUser(null)}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busyId === deletingUser.id}
                onClick={() => {
                  const target = deletingUser;
                  setDeletingUser(null);
                  onDelete(target);
                }}
              >
                <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
                Confirmar exclusão
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
