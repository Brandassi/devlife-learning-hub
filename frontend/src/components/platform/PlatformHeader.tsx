import type { ReactNode } from "react";
import { paths } from "../../routes";
import Breadcrumb from "../ui/Breadcrumb";

// The head every Platform page shares: where it sits, what it is, what it is for.
export default function PlatformHeader({
  title,
  subtitle,
  actions,
  root = false,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  // The Platform dashboard itself has nothing above it but the app.
  root?: boolean;
}) {
  return (
    <header className="platform-head">
      <Breadcrumb items={root ? [{ label: "Início", to: paths.home }] : [{ label: "Plataforma", to: paths.platform }]} />

      <div className="platform-head__row">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>

        {actions && <div className="platform-head__actions">{actions}</div>}
      </div>
    </header>
  );
}
