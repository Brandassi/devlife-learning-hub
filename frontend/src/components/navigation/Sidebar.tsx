import { Menu, Play, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useProgressRevision } from "../../hooks/useProgressRevision";
import { navigationFor } from "../../platform/experience/navigation";
import type { NavigationItem } from "../../platform/experience/navigation";
import { isManager as isManagerRole } from "../../platform/identity/permissions";
import { paths } from "../../routes";
import { getProgressSnapshot } from "../../services/progressService";
import SearchTrigger from "../search/SearchTrigger";
import ConflictIndicator from "../conflicts/ConflictIndicator";
import AccountMenu from "./AccountMenu";
import ThemeToggle from "./ThemeToggle";

type Item = Pick<NavigationItem, "label" | "to"> & { icon: LucideIcon };

export default function Sidebar() {
  const { session, signedIn, mode } = useAuth();
  const location = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useProgressRevision();
  const progress = getProgressSnapshot();
  const isManager = isManagerRole(session);
  const hasLessonInProgress = [...progress.statusById.values()].includes("IN_PROGRESS");
  const shortcut: Item | null =
    !isManager && hasLessonInProgress && progress.recommendedConceptId
      ? {
          label: "Continuar aula",
          to: paths.concept(progress.recommendedConceptId),
          icon: Play,
        }
      : null;

  const groups = !signedIn ? [] : navigationFor(mode ?? undefined, session);

  useEffect(() => {
    if (!isMobileOpen) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen]);

  return (
    <>
      <header className="mobile-topbar" aria-label="Barra superior móvel">
        <button
          type="button"
          className="mobile-topbar__menu-btn"
          aria-label={isMobileOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
          aria-expanded={isMobileOpen}
          aria-controls="app-sidebar"
          onClick={() => setIsMobileOpen((open) => !open)}
        >
          <Menu size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <span className="mobile-topbar__brand">Devlife</span>
      </header>

      {isMobileOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Fechar menu de navegação"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      <aside
        id="app-sidebar"
        className={`sidebar${isMobileOpen ? " sidebar--mobile-open" : ""}`}
        data-path={location.pathname}
      >
        <div className="sidebar__top">
          <div className="sidebar__brand-block">
            <h1 className="sidebar__brand">Devlife</h1>
            <button
              type="button"
              className="sidebar__mobile-close"
              aria-label="Fechar menu"
              onClick={() => setIsMobileOpen(false)}
            >
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          {!isManager && (
            <div className="sidebar__search">
              <SearchTrigger />
            </div>
          )}

          <nav aria-label="Navegação principal">
            {groups.map((group, index) => {
              const items: Item[] =
                index === 0 && shortcut
                  ? [group.items[0], shortcut, ...group.items.slice(1)].filter(Boolean)
                  : group.items;

              return (
                <div key={group.id} className="sidebar__group" data-group={group.id}>
                  {group.label && (
                    <p className="sidebar__group-title" id={`nav-${group.id}`}>
                      {group.label}
                    </p>
                  )}

                  <ul className="sidebar__navigation" aria-labelledby={group.label ? `nav-${group.id}` : undefined}>
                    {items.map((item) => (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.to === paths.home || item.to === paths.platform}
                          onClick={() => setIsMobileOpen(false)}
                          className={({ isActive }) =>
                            `sidebar__link${isActive ? " sidebar__link--active" : ""}`
                          }
                        >
                          <item.icon size={18} strokeWidth={1.6} aria-hidden="true" />
                          {item.label}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="sidebar__bottom">
          {!isManager && <ConflictIndicator />}

          <ThemeToggle />

          <AccountMenu />
        </div>
      </aside>
    </>
  );
}
