import { Menu, PanelLeftClose, PanelLeftOpen, Play, Search, X } from "lucide-react";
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
import { useCommandBar } from "../search/commandBarContext";
import SearchTrigger from "../search/SearchTrigger";
import ConflictIndicator from "../conflicts/ConflictIndicator";
import AccountMenu from "./AccountMenu";
import { isSidebarShortcut, sidebarToggleA11y, toggleSidebarCollapse, useSidebarCollapsed } from "./sidebarState";
import ThemeToggle from "./ThemeToggle";

type Item = Pick<NavigationItem, "label" | "to"> & { icon: LucideIcon };

export default function Sidebar() {
  const { session, signedIn, mode } = useAuth();
  const location = useLocation();
  const { open: openPalette, selectionVersion } = useCommandBar();
  const routeKey = `${location.pathname}${location.search}${location.hash}`;
  const [mobileMenu, setMobileMenu] = useState({
    open: false,
    selectionVersion,
    routeKey,
  });
  const isMobileOpen =
    mobileMenu.open &&
    mobileMenu.selectionVersion === selectionVersion &&
    mobileMenu.routeKey === routeKey;
  const setIsMobileOpen = (next: boolean | ((previous: boolean) => boolean)) => {
    setMobileMenu((previous) => {
      const currentOpen =
        previous.open &&
        previous.selectionVersion === selectionVersion &&
        previous.routeKey === routeKey;
      const resolved = typeof next === "function" ? next(currentOpen) : next;
      return {
        open: resolved,
        selectionVersion,
        routeKey,
      };
    });
  };
  const collapsed = useSidebarCollapsed();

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

  // Ctrl/Cmd + B and "[" fold the sidebar. It only exists as a rail on the desktop: on the phone the drawer rules.
  useEffect(() => {
    if (!signedIn) {
      return undefined;
    }

    function handleShortcut(event: KeyboardEvent) {
      if (window.matchMedia("(max-width: 820px)").matches || !isSidebarShortcut(event)) {
        return;
      }
      // "[" must not fold the menu under an open dialog.
      if (event.key === "[" && document.querySelector('[aria-modal="true"]')) {
        return;
      }

      event.preventDefault();
      toggleSidebarCollapse();
    }

    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [signedIn]);

  useEffect(() => {
    if (!isMobileOpen) {
      return undefined;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenu((previous) => ({ ...previous, open: false }));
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
        {signedIn && (
          <button
            type="button"
            className="mobile-topbar__search"
            aria-label="Abrir paleta de comandos"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={openPalette}
          >
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
            <kbd>Ctrl K</kbd>
          </button>
        )}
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
        className={`sidebar${isMobileOpen ? " sidebar--mobile-open" : ""}${collapsed ? " sidebar--collapsed" : ""}`}
        data-path={location.pathname}
      >
        <div className="sidebar__top">
          <div className="sidebar__brand-block">
            <div className="sidebar__brand">Devlife</div>
            {signedIn && (
              <button
                type="button"
                className="sidebar__collapse-toggle"
                aria-controls="app-sidebar"
                onClick={() => toggleSidebarCollapse()}
                {...sidebarToggleA11y(collapsed)}
              >
                {collapsed ? <PanelLeftOpen size={18} strokeWidth={1.7} aria-hidden="true" /> : <PanelLeftClose size={18} strokeWidth={1.7} aria-hidden="true" />}
              </button>
            )}
            <button
              type="button"
              className="sidebar__mobile-close"
              aria-label="Fechar menu"
              onClick={() => setIsMobileOpen(false)}
            >
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          {signedIn && (
            <div className="sidebar__search">
              <SearchTrigger label="Comandos e busca" title={collapsed ? "Comandos e busca (Ctrl+K)" : undefined} />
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
                          title={collapsed ? item.label : undefined}
                          className={({ isActive }) =>
                            `sidebar__link${isActive ? " sidebar__link--active" : ""}`
                          }
                        >
                          <item.icon size={18} strokeWidth={1.6} aria-hidden="true" />
                          <span className="sidebar__link-text">{item.label}</span>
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
