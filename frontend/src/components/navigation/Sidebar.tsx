import { Play, Waypoints } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../hooks/useAuth";
import { useResumeShortcut } from "../../hooks/useResume";
import { formatPercent } from "../../i18n/ptBR";
import { navigationFor } from "../../platform/experience/navigation";
import type { NavigationItem } from "../../platform/experience/navigation";
import { paths } from "../../routes";
import { getCourses } from "../../services/knowledgeService";
import ProgressBar from "../ui/ProgressBar";
import SearchTrigger from "../search/SearchTrigger";
import AccountMenu from "./AccountMenu";

type Item = Pick<NavigationItem, "label" | "to"> & { icon: LucideIcon };

export default function Sidebar() {

  const { data: courses } = useAsyncData(getCourses);
  const { session, mode } = useAuth();

  const course = courses?.[0];
  // The same decision as Home: a guided session, or else a lesson in progress,
  // stays one click away from every page.
  const resume = useResumeShortcut();
  const shortcut: Item | null =
    resume?.state === "session" && resume.href
      ? { label: "Sessão em andamento", to: resume.href, icon: Play }
      : resume?.state === "lesson" && resume.href
        ? { label: "Continuar aula", to: resume.href, icon: Play }
        : null;

  
  const groups = mode === null ? [] : navigationFor(mode, session);

  return (
    <aside
      className="sidebar"
    >
      <div className="sidebar__top">

        <div className="sidebar__brand-block">
          <span className="sidebar__mark" aria-hidden="true">
            <Waypoints size={16} strokeWidth={1.6} />
          </span>

          <h1 className="sidebar__brand">DevLife</h1>
        </div>

        <div className="sidebar__search">
          <SearchTrigger />
        </div>

        <nav aria-label="Navegação principal">
          {groups.map((group, index) => {
            const items: Item[] = index === 0 && shortcut ? [shortcut, ...group.items] : group.items;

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
                        end={item.to === paths.home || item.to === paths.lplatform}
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
        {course && (
          <div className="sidebar__journey">
            <h4 className="sidebar__journey-title">{course.title}</h4>

            <p className="sidebar__journey-area">{course.area}</p>

            <div className="sidebar__journey-progress">
              <ProgressBar value={course.progress} label={`Progresso em ${course.title}`} />

              <span>{formatPercent(course.progress)}</span>
            </div>
          </div>
        )}

        <AccountMenu />
      </div>

    </aside>
  );
}
