'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { VxCommandPalette, crossAppUrl, useT } from '@vectra/ui';
import { useAuth } from '../../context/AuthContext';
import type { WorkspaceKind } from '../../lib/api/tenantWorkspace.api';
import { useShellShortcuts } from '../../lib/hooks/useShellShortcuts';
import { useWorkspaceBySlug } from '../../lib/hooks/useWorkspaces';
import { useShellOverlays } from '../../lib/shell/ShellOverlaysContext';
import { visibleNav } from '../../lib/shell/navModel';
import { buildPaletteGroups } from '../../lib/shell/paletteItems';
import type { ShortcutScreen } from '../../lib/shell/shortcuts';
import { buildWsHref, parseWsPath } from '../../lib/shell/wsPath';
import { NewProjectDialog } from './NewProjectDialog';
import { useWorkspaceActions } from './useWorkspaceActions';

/** Root-mounted Cmd-K palette and the only global keydown owner (D-13, D-14). */
export function ShellPalette() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { paletteOpen, closePalette, togglePalette, launchPickHandler } = useShellOverlays();
  const actions = useWorkspaceActions();
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  const parsed = parseWsPath(pathname);
  const slug = parsed ? parsed.slug : null;
  const { workspace, workspaces } = useWorkspaceBySlug(slug);

  const screen: ShortcutScreen = !user ? 'none' : pathname === '/' ? 'launch' : parsed ? 'shell' : 'none';
  const kind: WorkspaceKind = workspace?.kind ?? 'dispatcher';
  const enabledModules = workspace?.enabled_modules ?? [];
  const isDark = resolvedTheme === 'dark';
  const nav = visibleNav(kind, enabledModules);

  useShellShortcuts({
    screen,
    navCount: nav.length,
    paletteOpen,
    launchReady: !!launchPickHandler,
    onTogglePalette: togglePalette,
    onNavJump: (index) => {
      const item = nav[index];
      if (slug && item) router.push(buildWsHref(slug, item.path));
    },
    onLaunchPick: (index) => launchPickHandler?.(index),
  });

  useEffect(() => {
    if (screen === 'none' && paletteOpen) closePalette();
  }, [screen, paletteOpen, closePalette]);

  const groups = useMemo(
    () =>
      buildPaletteGroups({
        screen: screen === 'launch' ? 'launch' : 'shell',
        kind,
        slug,
        enabledModules,
        workspaces,
        currentSlug: slug,
        isAdmin: user?.role === 'admin',
        isDark,
        t,
        cmrUrl: crossAppUrl('cmr', '/'),
        handlers: {
          go: (href) => router.push(href),
          openExternal: (url) => {
            window.open(url, '_blank', 'noopener,noreferrer');
          },
          switchWorkspace: actions.switchTo,
          openKind: (k) => {
            void actions.openKind(k, workspaces);
          },
          newProject: () => {
            closePalette();
            setNewProjectOpen(true);
          },
          toggleTheme: () => setTheme(isDark ? 'light' : 'dark'),
          allWorkspaces: actions.goAllWorkspaces,
          signOut: actions.signOut,
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen, kind, slug, workspace, workspaces, user?.role, isDark, t, router, actions.switchTo, actions.openKind, actions.goAllWorkspaces, actions.signOut, closePalette, setTheme],
  );

  if (screen === 'none') return null;

  return (
    <>
      <VxCommandPalette open={paletteOpen} onClose={closePalette} groups={groups} workspaceKind={kind} />
      {screen === 'shell' && slug ? (
        <NewProjectDialog open={newProjectOpen} slug={slug} onClose={() => setNewProjectOpen(false)} />
      ) : null}
    </>
  );
}

export default ShellPalette;
