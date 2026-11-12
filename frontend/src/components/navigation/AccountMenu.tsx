import { LogOut } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { signOut } from "../../platform/auth/sessionService";
import { fullName } from "../../platform/identity/identity";
import { studentSyncNotice } from "../../platform/sync/studentSyncNotice";

const roleLabels = { ADMIN: "Administrador", STUDENT: "Estudante" } as const;

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

// Who is signed in, with the way out. For a student it also carries the only
// thing they hear about synchronization, in plain words.
export default function AccountMenu() {
  const { session, mode } = useAuth();
  const sync = useSyncStatus();
  const user = session.user;

  if (user === null || mode === null) {
    return null;
  }

  const notice = mode === "STUDENT" ? studentSyncNotice(sync.state) : null;

  return (
    <div className="account" data-mode={mode}>
      {notice && (
        <p className="account__notice" role="status">
          {notice}
        </p>
      )}

      <div className="account__row">
        <span className="account__avatar" aria-hidden="true">
          {initials(user.firstName, user.lastName)}
        </span>

        <div className="account__who">
          <span className="account__name" title={fullName(user)}>
            {fullName(user)}
          </span>
          <span className="account__role">{roleLabels[mode]}</span>
        </div>

        <button type="button" className="account__signout" onClick={() => void signOut()} aria-label="Sair">
          <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
