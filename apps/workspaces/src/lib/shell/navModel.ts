import {
  Blocks,
  Building2,
  CalendarClock,
  Columns,
  Container,
  CreditCard,
  FileText,
  FolderArchive,
  LayoutDashboard,
  Package,
  Radar,
  Settings,
  Store,
  Truck,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { crossAppUrl, type PlainKey } from '@vectra/ui';
import type { WorkspaceKind } from '@/lib/api/tenantWorkspace.api';

export type NavKey =
  | 'today'
  | 'tower'
  | 'clients'
  | 'fleet'
  | 'projects'
  | 'programs'
  | 'automations'
  | 'pipeline'
  | 'vehicles';

export interface NavItemDef {
  key: NavKey;
  labelKey: PlainKey;
  shortKey: PlainKey;
  icon: LucideIcon;
  /** Rest path under /w/{slug}, e.g. '/dashboard'. */
  path: string;
  module?: string;
}

export interface ExtraDef {
  key: 'settings' | 'team' | 'billing' | 'documents' | 'marketplace' | 'cmr';
  labelKey: PlainKey;
  icon: LucideIcon;
  path?: string;
  external?: boolean;
  externalUrl?: string;
}

const today = (path: string, icon: LucideIcon = LayoutDashboard): NavItemDef => ({
  key: 'today',
  labelKey: 'shell.nav.label.today',
  shortKey: 'shell.nav.short.today',
  icon,
  path,
});
const tower: NavItemDef = {
  key: 'tower',
  labelKey: 'shell.nav.label.tower',
  shortKey: 'shell.nav.short.tower',
  icon: Radar,
  path: '/tower',
};
const clients: NavItemDef = {
  key: 'clients',
  labelKey: 'shell.nav.label.clients',
  shortKey: 'shell.nav.short.clients',
  icon: Building2,
  path: '/clients',
  module: 'records',
};
const fleet: NavItemDef = {
  key: 'fleet',
  labelKey: 'shell.nav.label.fleet',
  shortKey: 'shell.nav.short.fleet',
  icon: Truck,
  path: '/fleet',
  module: 'fleet',
};
const projects: NavItemDef = {
  key: 'projects',
  labelKey: 'shell.nav.label.projects',
  shortKey: 'shell.nav.short.projects',
  icon: FileText,
  path: '/projects',
};
const programs: NavItemDef = {
  key: 'programs',
  labelKey: 'shell.nav.label.programs',
  shortKey: 'shell.nav.short.programs',
  icon: Blocks,
  path: '/programs',
  module: 'programs',
};
const automations: NavItemDef = {
  key: 'automations',
  labelKey: 'shell.nav.label.automations',
  shortKey: 'shell.nav.short.automations',
  icon: Zap,
  path: '/automations',
  module: 'automations',
};
const pipeline: NavItemDef = {
  key: 'pipeline',
  labelKey: 'shell.nav.label.pipeline',
  shortKey: 'shell.nav.short.pipeline',
  icon: Columns,
  path: '/pipeline',
};
const vehicles: NavItemDef = {
  key: 'vehicles',
  labelKey: 'shell.nav.label.vehicles',
  shortKey: 'shell.nav.short.vehicles',
  icon: Truck,
  path: '/fleet',
  module: 'fleet',
};

export const NAV: Record<WorkspaceKind, readonly NavItemDef[]> = {
  dispatcher: [today('/dashboard'), tower, clients, fleet, projects, programs, automations],
  spedition: [pipeline, clients, projects, programs, automations],
  delivery: [today('/today', CalendarClock), vehicles, clients, projects, programs, automations],
};

export const KIND_ICON: Record<WorkspaceKind, LucideIcon> = {
  dispatcher: Radar,
  spedition: Container,
  delivery: Package,
};

/** Destinations reachable only from the avatar menu and the palette (D-07). */
export const EXTRAS: readonly ExtraDef[] = [
  { key: 'settings', labelKey: 'shell.menu.settings', icon: Settings, path: '/settings' },
  { key: 'team', labelKey: 'shell.menu.team', icon: Users, path: '/team' },
  { key: 'billing', labelKey: 'shell.menu.billing', icon: CreditCard, path: '/billing' },
  { key: 'documents', labelKey: 'shell.menu.documents', icon: FolderArchive, path: '/archive' },
  { key: 'marketplace', labelKey: 'shell.menu.marketplace', icon: Store, path: '/marketplace', externalUrl: crossAppUrl('marketplace', '/board') },
  { key: 'cmr', labelKey: 'shell.menu.cmr', icon: FileText, external: true },
];

/** Routes that are placeholders until their roadmap phase ships. */
export const ROADMAP_PATHS = ['/today'] as const;

export function visibleNav(kind: WorkspaceKind, enabled: readonly string[]): NavItemDef[] {
  const set = new Set(enabled);
  return NAV[kind].filter((item) => !item.module || set.has(item.module));
}

export function splitForMobileDock<T>(items: readonly T[]): { primary: T[]; overflow: T[] } {
  if (items.length <= 5) return { primary: [...items], overflow: [] };
  return { primary: items.slice(0, 4), overflow: items.slice(4) };
}

export function landingPath(kind: WorkspaceKind, enabled: readonly string[]): string {
  return visibleNav(kind, enabled)[0]?.path ?? '/';
}
