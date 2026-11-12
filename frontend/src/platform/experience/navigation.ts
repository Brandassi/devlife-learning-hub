import {
  Activity,
  ChartNoAxesColumn,
  Columns2,
  DatabaseBackup,
  Hexagon,
  History,
  KeyRound,
  House,
  LayoutDashboard,
  MonitorSmartphone,
  RefreshCw,
  Route,
  ShieldCheck,
  Users,
  Waypoints,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PlatformSession } from "../identity/identity";
import { can } from "../identity/permissions";
import type { Permission } from "../identity/permissions";
import { paths } from "../../routes";
import type { ExperienceMode } from "./experienceMode";

// What the sidebar offers each experience. One list per area, each entry with the
// permission it needs, so an entry shows only when the session holds it: a
// student's menu is the Learning OS because a student holds nothing else.
//
//   Learning OS   everyone: the learning experience, unchanged
//   Platform      administrators: the control center, one place for what used to
//                 be loose pages (Backup, Synchronization) and what is new

export interface NavigationItem {
  label: string;
  to: string;
  icon: LucideIcon;
  requires: Permission;
}

export interface NavigationGroup {
  id: "learning" | "platform";
  // The heading of the group; the Learning OS has none, it is the app itself.
  label: string | null;
  items: NavigationItem[];
}

const LEARNING: NavigationItem[] = [
  { label: "Início", to: paths.home, icon: House, requires: "learning:use" },
  { label: "Jornada", to: paths.journey, icon: Route, requires: "learning:use" },
  { label: "Conhecimento", to: paths.knowledge, icon: Columns2, requires: "learning:use" },
  { label: "Conceitos", to: paths.conceptIndex, icon: Hexagon, requires: "learning:use" },
  { label: "Grafo", to: paths.graph(), icon: Waypoints, requires: "learning:use" },
  { label: "Análises", to: paths.analytics, icon: ChartNoAxesColumn, requires: "learning:use" },
  { label: "Linha do tempo", to: paths.timeline, icon: History, requires: "learning:use" },
];

const PLATFORM: NavigationItem[] = [
  { label: "Plataforma", to: paths.platform, icon: LayoutDashboard, requires: "platform:view" },
  { label: "Sincronização", to: paths.sync, icon: RefreshCw, requires: "sync:view" },
  { label: "Dispositivos", to: paths.devices, icon: MonitorSmartphone, requires: "device:view-all" },
  { label: "Propriedade", to: paths.ownership, icon: KeyRound, requires: "platform:view" },
  { label: "Recuperação", to: paths.recovery, icon: DatabaseBackup, requires: "recovery:use" },
  { label: "Usuários", to: paths.users, icon: Users, requires: "user:manage" },
  { label: "Papéis", to: paths.roles, icon: ShieldCheck, requires: "platform:view" },
  { label: "Análises do sistema", to: paths.platformAnalytics, icon: Activity, requires: "analytics:view-all" },
];

const AREAS: Record<ExperienceMode, NavigationGroup[]> = {
  STUDENT: [{ id: "learning", label: null, items: LEARNING }],
  ADMIN: [
    { id: "learning", label: null, items: LEARNING },
    { id: "platform", label: "Plataforma", items: PLATFORM },
  ],
};

export function navigationFor(mode: ExperienceMode, session: Pick<PlatformSession, "permissions">): NavigationGroup[] {
  return AREAS[mode]
    .map((group) => ({ ...group, items: group.items.filter((item) => can(session, item.requires)) }))
    .filter((group) => group.items.length > 0);
}
