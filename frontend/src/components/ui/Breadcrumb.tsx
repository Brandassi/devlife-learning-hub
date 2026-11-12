import { Fragment } from "react";
import { Link } from "react-router-dom";
import { colors } from "../../theme";

interface BreadcrumbItem {
  label: string;
  to: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export default function Breadcrumb({ items }: BreadcrumbProps) {
  return (
    <nav
      aria-label="Trilha de navegação"
      style={{
        marginBottom: "16px",
        fontSize: "14px",
        color: colors.textSecondary,
      }}
    >
      {items.map((item, index) => (
        <Fragment key={item.to}>
          {index > 0 && (
            <span aria-hidden="true" style={{ margin: "0 8px" }}>
              ›
            </span>
          )}

          <Link
            to={item.to}
            style={{ color: "inherit", textDecoration: "none" }}
          >
            {item.label}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
