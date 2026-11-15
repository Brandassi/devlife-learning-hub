import { Check, Minus } from "lucide-react";
import PlatformHeader from "../../components/platform/PlatformHeader";
import { permissionLabels, roleLabels } from "../../components/platform/permissionLabels";
import { useServerQuery } from "../../hooks/useServerQuery";
import { describeApiError } from "../../platform/auth/authClient";
import { getRoleMatrix } from "../../platform/auth/platformService";

// What each role may do, as the server decides it. Read-only: there is one role
// per user and the two roles are fixed, so there is nothing to edit here; the
// page exists so nobody has to guess what an administrator or a student can do.
export default function Roles() {
  const { data, error } = useServerQuery(getRoleMatrix);

  return (
    <div className="platform-page">
      <PlatformHeader
        title="Papéis"
        subtitle="Cada pessoa tem um único papel. O administrador faz tudo o que o estudante faz, e mais a plataforma."
      />

      {error !== undefined && (
        <p className="auth-form__error" role="alert">
          {describeApiError(error)}
        </p>
      )}

      {data && (
          <div className="users-scroll">
            <table className="roles-table">
              <thead>
                <tr>
                  <th scope="col">Permissão</th>
                  <th scope="col">{roleLabels.ADMIN}</th>
                  <th scope="col">{roleLabels.MODERATOR}</th>
                  <th scope="col">{roleLabels.STUDENT}</th>
                </tr>
              </thead>

              <tbody>
                {data.permissions.map((permission) => {
                  const label = permissionLabels[permission];

                  return (
                    <tr key={permission}>
                      <th scope="row">
                        <span className="roles-table__title">{label?.title ?? permission}</span>
                        <span className="roles-table__detail">{label?.detail}</span>
                        <code>{permission}</code>
                      </th>

                      {(["ADMIN", "MODERATOR", "STUDENT"] as const).map((role) => {
                        const allowed = data.roles[role]?.includes(permission) ?? false;

                        return (
                          <td key={role} data-allowed={allowed ? "true" : "false"}>
                            {allowed ? (
                              <Check size={16} strokeWidth={2} aria-label="Permitido" />
                            ) : (
                              <Minus size={16} strokeWidth={1.6} aria-label="Não permitido" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
      )}
    </div>
  );
}
