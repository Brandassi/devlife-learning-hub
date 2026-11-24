import {
  Activity,
  BookOpenCheck,
  ChartNoAxesColumn,
  DatabaseBackup,
  House,
  LayoutDashboard,
  Library,
  MonitorSmartphone,
  RefreshCw,
  Route,
  ShieldCheck,
  Siren,
  UserCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PlatformSession } from "../identity/identity";
import type { Permission } from "../identity/permissions";
import { paths } from "../../routes";
import type { ExperienceMode } from "./experienceMode";

export interface NavigationItem {
  label: string;
  to: string;
  icon: LucideIcon;
  requires: Permission;
}

export interface NavigationGroup {
  id: "learning" | "platform";
  label: string | null;
  items: NavigationItem[];
}

const LEARNING: NavigationItem[] = [
  { label: "Início", to: paths.home, icon: House, requires: "learning:use" },
  { label: "Cursos", to: paths.courses, icon: Library, requires: "learning:use" },
  { label: "Jornada", to: paths.journey, icon: Route, requires: "learning:use" },
  { label: "Playbook Técnico", to: paths.playbook, icon: BookOpenCheck, requires: "learning:use" },
  { label: "Simulador de Incidentes", to: paths.incidents, icon: Siren, requires: "learning:use" },
  { label: "Auditoria de APIs", to: paths.apiGovernance, icon: ShieldCheck, requires: "learning:use" },
  { label: "Análises", to: paths.analytics, icon: ChartNoAxesColumn, requires: "learning:use" },
];

const PLATFORM: NavigationItem[] = [
  { label: "Plataforma", to: paths.platform, icon: LayoutDashboard, requires: "platform:view" },
  { label: "Visão de Gestão", to: paths.manager, icon: UserCheck, requires: "platform:view" },
  { label: "Sincronização", to: paths.sync, icon: RefreshCw, requires: "sync:view" },
  { label: "Dispositivos", to: paths.devices, icon: MonitorSmartphone, requires: "device:view-all" },
  { label: "Recuperação", to: paths.recovery, icon: DatabaseBackup, requires: "recovery:use" },
  { label: "Usuários", to: paths.users, icon: Users, requires: "user:manage" },
  { label: "Análises do sistema", to: paths.platformAnalytics, icon: Activity, requires: "analytics:view-all" },
];

const GROUPS: NavigationGroup[] = [
  { id: "learning", label: null, items: LEARNING },
  { id: "platform", label: "Plataforma", items: PLATFORM },
];

const MANAGER_GROUPS: NavigationGroup[] = [
  {
    id: "learning",
    label: null,
    items: [
      { label: "Visão de Gestão", to: paths.manager, icon: UserCheck, requires: "platform:view" },
    ],
  },
];

export function navigationFor(
  mode?: ExperienceMode,
  session?: Pick<PlatformSession, "permissions" | "role">,
): NavigationGroup[] {
  if (mode === "MANAGER" || session?.role === "MANAGER") {
    return MANAGER_GROUPS;
  }
  return GROUPS;
}
