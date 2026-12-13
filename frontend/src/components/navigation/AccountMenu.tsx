import { KeyRound, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { signOut } from "../../platform/auth/sessionService";
import { fullName } from "../../platform/identity/identity";
import { paths } from "../../routes";
import { getActiveCourse, subscribeActiveCourse } from "../../services/courseService";
import { roleLabels } from "../platform/permissionLabels";

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export default function AccountMenu() {
  const { session, mode } = useAuth();
  const [activeCourseTitle, setActiveCourseTitle] = useState(() => getActiveCourse().title);

  useEffect(() => {
    return subscribeActiveCourse(() => {
      setActiveCourseTitle(getActiveCourse().title);
    });
  }, []);

  const user = session.user;

  if (user === null || mode === null) {
    return null;
  }

  return (
    <div className="account" data-mode={mode}>
      <div className="account__row">
        <span className="account__avatar" aria-hidden="true">
          {initials(user.firstName, user.lastName)}
        </span>

        <div className="account__who">
          <span className="account__name" title={fullName(user)}>
            {fullName(user)}
          </span>
          <span className="account__role" title={activeCourseTitle}>
            {roleLabels[session.role]} · {activeCourseTitle}
          </span>
        </div>

        <Link
          to={paths.accountSecurity}
          className="account__signout"
          aria-label="Minha conta: segurança"
          title="Minha conta: segurança"
        >
          <KeyRound size={16} strokeWidth={1.6} aria-hidden="true" />
        </Link>

        <button type="button" className="account__signout" onClick={() => void signOut()} aria-label="Sair" title="Sair">
          <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
