import { createElement, type ReactNode } from 'react';
import { FolderPlus, LayoutGrid, LogOut, Moon, Sun, type LucideIcon } from 'lucide-react';
import type { PlainKey, VxPaletteGroup, VxPaletteItem } from '@vectra/ui';
import type { WorkspaceKind, WorkspaceListItem } from '../api/tenantWorkspace.api';
import { missingKinds } from './launch';
import { EXTRAS, KIND_ICON, visibleNav } from './navModel';
import { buildWsHref } from './wsPath';

export interface PaletteHandlers {
  go(href: string): void;
  openExternal(url: string): void;
  switchWorkspace(ws: WorkspaceListItem): void;
  openKind(kind: WorkspaceKind): void;
  newProject(): void;
  toggleTheme(): void;
  allWorkspaces(): void;
  signOut(): void;
}

export interface PaletteContext {
  screen: 'launch' | 'shell';
  kind: WorkspaceKind;
  slug: string | null;
  enabledModules: readonly string[];
  workspaces: WorkspaceListItem[];
  currentSlug: string | null;
  isAdmin: boolean;
  isDark: boolean;
  t: (key: PlainKey, vars?: Record<string, string | number>) => string;
  cmrUrl: string;
  handlers: PaletteHandlers;
}

const KIND_NAME_KEY: Record<WorkspaceKind, PlainKey> = {
  dispatcher: 'shell.kind.name.dispatcher',
  spedition: 'shell.kind.name.spedition',
  delivery: 'shell.kind.name.delivery',
};

function icon(Icon: LucideIcon): ReactNode {
  return createElement(Icon, { size: 16, strokeWidth: 1.75, 'aria-hidden': true });
}

function goToItems(ctx: PaletteContext): VxPaletteItem[] {
  const { slug, handlers, t } = ctx;
  const items: VxPaletteItem[] = [];
  visibleNav(ctx.kind, ctx.enabledModules).forEach((nav, index) => {
    if (!slug) return;
    items.push({
      id: `nav-${nav.key}`,
      label: t(nav.labelKey),
      hint: `Alt+${index + 1}`,
      icon: icon(nav.icon),
      run: () => handlers.go(buildWsHref(slug, nav.path)),
    });
  });
  EXTRAS.forEach((extra) => {
    if (extra.external) {
      items.push({
        id: `extra-${extra.key}`,
        label: t(extra.labelKey),
        hint: '↗',
        icon: icon(extra.icon),
        run: () => handlers.openExternal(ctx.cmrUrl),
      });
      return;
    }
    if (extra.externalUrl) {
      const targetUrl = extra.externalUrl;
      items.push({
        id: `extra-${extra.key}`,
        label: t(extra.labelKey),
        hint: '↗',
        icon: icon(extra.icon),
        run: () => handlers.openExternal(targetUrl),
      });
      return;
    }
    const path = extra.path;
    if (!slug || !path) return;
    items.push({
      id: `extra-${extra.key}`,
      label: t(extra.labelKey),
      icon: icon(extra.icon),
      run: () => handlers.go(buildWsHref(slug, path)),
    });
  });
  return items;
}

function switchItems(ctx: PaletteContext): VxPaletteItem[] {
  const { t, handlers } = ctx;
  const items: VxPaletteItem[] = ctx.workspaces.map((ws) => ({
    id: `ws-${ws.slug}`,
    label: ws.name,
    hint: t(KIND_NAME_KEY[ws.kind]),
    icon: icon(KIND_ICON[ws.kind]),
    run: () => handlers.switchWorkspace(ws),
  }));
  for (const kind of missingKinds(ctx.workspaces)) {
    if (kind === 'delivery') {
      items.push({
        id: 'setup-delivery',
        label: t(KIND_NAME_KEY.delivery),
        hint: t('shell.kind.roadmap'),
        icon: icon(KIND_ICON.delivery),
        run: () => handlers.openKind('delivery'),
      });
    } else if (ctx.isAdmin) {
      items.push({
        id: `setup-${kind}`,
        label: t('shell.switcher.setUp', { kind: t(KIND_NAME_KEY[kind]) }),
        icon: icon(KIND_ICON[kind]),
        run: () => handlers.openKind(kind),
      });
    }
  }
  return items;
}

function actionItems(ctx: PaletteContext): VxPaletteItem[] {
  const { t, handlers } = ctx;
  const items: VxPaletteItem[] = [];
  if (ctx.screen === 'shell') {
    items.push({
      id: 'action-new-project',
      label: t('shell.palette.action.newProject'),
      icon: icon(FolderPlus),
      run: () => handlers.newProject(),
    });
  }
  items.push(
    {
      id: 'action-theme',
      label: ctx.isDark ? t('shell.palette.action.toLight') : t('shell.palette.action.toDark'),
      icon: icon(ctx.isDark ? Sun : Moon),
      run: () => handlers.toggleTheme(),
    },
    {
      id: 'action-all-workspaces',
      label: t('shell.palette.action.allWorkspaces'),
      icon: icon(LayoutGrid),
      run: () => handlers.allWorkspaces(),
    },
    {
      id: 'action-sign-out',
      label: t('shell.palette.action.signOut'),
      icon: icon(LogOut),
      run: () => handlers.signOut(),
    },
  );
  return items;
}

/** Pure palette model. The loads and clients groups stay empty until 97.13 supplies a data source (D-13). */
export function buildPaletteGroups(ctx: PaletteContext): VxPaletteGroup[] {
  const groups: VxPaletteGroup[] = [];
  if (ctx.screen === 'shell') {
    groups.push({ id: 'goTo', label: ctx.t('shell.palette.group.goTo'), items: goToItems(ctx) });
  }
  groups.push(
    { id: 'switchWorkspace', label: ctx.t('shell.palette.group.switchWorkspace'), items: switchItems(ctx) },
    { id: 'actions', label: ctx.t('shell.palette.group.actions'), items: actionItems(ctx) },
    { id: 'loads', label: ctx.t('shell.palette.group.loads'), items: [] },
    { id: 'clients', label: ctx.t('shell.palette.group.clients'), items: [] },
  );
  return groups;
}
