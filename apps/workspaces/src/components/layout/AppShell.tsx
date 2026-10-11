'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { VxSkeleton, useT } from '@vectra/ui';
import { useAuth } from '../../context/AuthContext';
import type { WorkspaceKind, WorkspaceListItem } from '../../lib/api/tenantWorkspace.api';
import { useIsDesktop } from '../../lib/hooks/useMediaQuery';
import { companyNameFrom } from '../../lib/shell/launch';
import { activeNavKey, parseWsPath } from '../../lib/shell/wsPath';
import { visibleNav } from '../../lib/shell/navModel';
import { useShellOverlays } from '../../lib/shell/ShellOverlaysContext';
import { DeliveryDock } from '../shell/DeliveryDock';
import { MobileDock } from '../shell/MobileDock';
import { RailNav } from '../shell/RailNav';
import { ShellHeader } from '../shell/ShellHeader';
import { ShellNotificationBell } from '../shell/ShellNotificationBell';
import { TopbarNav } from '../shell/TopbarNav';
import { useWorkspaceActions } from '../shell/useWorkspaceActions';

export type ShellState = 'ready' | 'resolving' | 'notFound';

export interface AppShellViewProps {
  kind: WorkspaceKind;
  slug: string;
  state: ShellState;
  workspaceName: string | null;
  workspaces: WorkspaceListItem[];
  workspacesState: 'loading' | 'error' | 'ready';
  isAdmin: boolean;
  user: { name: string; email: string; companyName: string };
  isDark: boolean;
  isDesktop: boolean | null;
  activeKey: string | null;
  enabledModules: readonly string[];
  bell: ReactNode;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onNavigate: (href: string) => void;
  onSelectWorkspace: (slug: string) => void;
  onSetUpKind: (kind: WorkspaceKind) => void;
  onAllWorkspaces: () => void;
  onRetryWorkspaces: () => void;
  onOpenPalette: () => void;
  children: ReactNode;
}

function SkeletonNav() {
  return (
    <div aria-hidden="true" className="flex gap-2 p-2">
      {[0, 1, 2, 3, 4].map((i) => (
        <VxSkeleton key={i} shape="circle" />
      ))}
    </div>
  );
}

export function AppShellView(props: AppShellViewProps) {
  const { t } = useT();
  const { state, slug, isDesktop } = props;
  const notFound = state === 'notFound';
  const resolving = state === 'resolving';
  const kind: WorkspaceKind = notFound ? 'dispatcher' : props.kind;
  const items = visibleNav(kind, props.enabledModules);
  const showNav = !notFound && !resolving && isDesktop !== null;
  const skeletonNav = !notFound && (resolving || isDesktop === null);
  const compact = isDesktop === false;
  const navProps = { items, slug, activeKey: props.activeKey };

  const mainClass = [
    'workspace-main flex-1 min-w-0 relative',
    showNav && isDesktop && kind === 'delivery' ? 'shell-main--dock' : '',
    showNav && compact ? 'shell-main--mobile' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div data-ws={kind} className="vx-shell">
      <a href="#main-content" className="shell-skip">
        {t('shell.a11y.skipLink')}
      </a>
      <ShellHeader
        kind={kind}
        slug={slug}
        workspaceName={props.workspaceName}
        workspaces={props.workspaces}
        state={props.workspacesState}
        isAdmin={props.isAdmin}
        currentSlug={slug}
        name={props.user.name}
        email={props.user.email}
        companyName={props.user.companyName}
        isDark={props.isDark}
        compact={compact}
        bell={props.bell}
        onToggleTheme={props.onToggleTheme}
        onSignOut={props.onSignOut}
        onNavigate={props.onNavigate}
        onSelectWorkspace={props.onSelectWorkspace}
        onSetUpKind={props.onSetUpKind}
        onAllWorkspaces={props.onAllWorkspaces}
        onRetry={props.onRetryWorkspaces}
        onOpenPalette={props.onOpenPalette}
        onWordmark={props.onAllWorkspaces}
      />
      {showNav && isDesktop && kind === 'spedition' ? <TopbarNav {...navProps} /> : null}
      {skeletonNav ? <SkeletonNav /> : null}
      <div className="shell-body">
        {showNav && isDesktop && kind === 'dispatcher' ? <RailNav {...navProps} /> : null}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <main id="main-content" className={mainClass} aria-busy={resolving ? 'true' : undefined}>
            {resolving ? <span className="sr-only">{t('shell.workspace.loading')}</span> : null}
            {props.children}
          </main>
          {showNav && isDesktop && kind === 'delivery' ? <DeliveryDock {...navProps} /> : null}
        </div>
      </div>
      {showNav && compact ? <MobileDock {...navProps} kind={kind} /> : null}
    </div>
  );
}

interface AppShellProps {
  slug: string;
  state: ShellState;
  workspace: WorkspaceListItem | null;
  workspaces: WorkspaceListItem[];
  workspacesState: 'loading' | 'error' | 'ready';
  onRetryWorkspaces?: () => void;
  children: ReactNode;
}

export default function AppShell({
  slug,
  state,
  workspace,
  workspaces,
  workspacesState,
  onRetryWorkspaces,
  children,
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const isDesktop = useIsDesktop();
  const actions = useWorkspaceActions();
  const { openPalette } = useShellOverlays();

  const kind: WorkspaceKind = workspace?.kind ?? 'dispatcher';
  const enabledModules = workspace?.enabled_modules ?? [];
  const isDark = resolvedTheme === 'dark';
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || '';
  const rest = parseWsPath(pathname ?? '')?.rest ?? '/';
  const activeKey = activeNavKey(rest, visibleNav(kind, enabledModules));
  const onNavigate = (href: string) => router.push(href);

  return (
    <AppShellView
      kind={kind}
      slug={slug}
      state={state}
      workspaceName={workspace?.name ?? null}
      workspaces={workspaces}
      workspacesState={workspacesState}
      isAdmin={user?.role === 'admin'}
      user={{ name, email: user?.email ?? '', companyName: companyNameFrom(workspaces) }}
      isDark={isDark}
      isDesktop={isDesktop}
      activeKey={activeKey}
      enabledModules={enabledModules}
      bell={<ShellNotificationBell slug={slug} compact={isDesktop === false} onNavigate={onNavigate} />}
      onToggleTheme={() => setTheme(isDark ? 'light' : 'dark')}
      onSignOut={actions.signOut}
      onNavigate={onNavigate}
      onSelectWorkspace={(next) => {
        const ws = workspaces.find((w) => w.slug === next);
        if (ws) actions.switchTo(ws);
      }}
      onSetUpKind={(next) => {
        void actions.openKind(next, workspaces);
      }}
      onAllWorkspaces={actions.goAllWorkspaces}
      onRetryWorkspaces={onRetryWorkspaces ?? (() => {})}
      onOpenPalette={openPalette}
    >
      {children}
    </AppShellView>
  );
}
