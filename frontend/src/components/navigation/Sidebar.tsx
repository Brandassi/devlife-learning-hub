import { Play } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useProgressRevision } from "../../hooks/useProgressRevision";
import { navigationFor } from "../../platform/experience/navigation";
import type { NavigationItem } from "../../platform/experience/navigation";
import { paths } from "../../routes";
import { getProgressSnapshot } from "../../services/progressService";
import SearchTrigger from "../search/SearchTrigger";
import BrandLogo from "../brand/BrandLogo";
import ConflictIndicator from "../conflicts/ConflictIndicator";
import AccountMenu from "./AccountMenu";

type Item = Pick<NavigationItem, "label" | "to"> & { icon: LucideIcon };

export default function Sidebar() {
  const { session, mode } = useAuth();

  useProgressRevision();
  const progress = getProgressSnapshot();
  const hasLessonInProgress = [...progress.statusById.values()].includes("IN_PROGRESS");
  const shortcut: Item | null =
    hasLessonInProgress && progress.recommendedConceptId
      ? {
          label: "Continuar aula",
          to: paths.concept(progress.recommendedConceptId),
          icon: Play,
        }
      : null;

  const groups = mode === null ? [] : navigationFor(mode, session);

  return (
    <aside className="sidebar">
      <div className="sidebar__top">
        <div className="sidebar__brand-block">
          <h1 className="sidebar__brand">
            <BrandLogo variant="sidebar" />
          </h1>
        </div>

        <div className="sidebar__search">
          <SearchTrigger />
        </div>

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
        <ConflictIndicator />

        <AccountMenu />
      </div>
    </aside>
  );
}
