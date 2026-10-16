'use client';

import type { ReactNode } from 'react';
import { VxBadge, useT } from '@vectra/ui';
import { AvatarMenu, type AvatarMenuProps } from './AvatarMenu';
import { SearchTrigger } from './SearchTrigger';
import { WorkspaceSwitcher, type WorkspaceSwitcherProps } from './WorkspaceSwitcher';

export type ShellHeaderProps = WorkspaceSwitcherProps &
  AvatarMenuProps & {
    bell: ReactNode;
    onOpenPalette: () => void;
    onWordmark: () => void;
  };

export function ShellHeader(props: ShellHeaderProps) {
  const { t } = useT();
  const { compact, kind, bell, onOpenPalette, onWordmark } = props;
  const switcher = (
    <WorkspaceSwitcher
      kind={kind}
      currentSlug={props.currentSlug}
      workspaceName={props.workspaceName}
      workspaces={props.workspaces}
      state={props.state}
      isAdmin={props.isAdmin}
      compact={compact}
      defaultOpen={props.defaultOpen}
      onRetry={props.onRetry}
      onSelectWorkspace={props.onSelectWorkspace}
      onSetUpKind={props.onSetUpKind}
      onAllWorkspaces={props.onAllWorkspaces}
    />
  );
  const avatar = (
    <AvatarMenu
      name={props.name}
      email={props.email}
      companyName={props.companyName}
      slug={props.slug}
      isDark={props.isDark}
      compact={compact}
      onToggleTheme={props.onToggleTheme}
      onSignOut={props.onSignOut}
      onNavigate={props.onNavigate}
    />
  );

  if (compact) {
    return (
      <header className="shell-header shell-glass shell-header-compact">
        {switcher}
        <div className="flex-1" />
        <SearchTrigger compact onOpen={onOpenPalette} />
        {bell}
        {avatar}
      </header>
    );
  }

  return (
    <header className="shell-header shell-glass">
      <button type="button" aria-label={t('shell.header.wordmark')} onClick={onWordmark} className="shell-header-wordmark shrink-0 rounded-vx-sm">
        {/* Static public asset; next/image adds nothing for a fixed-size local logo. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/vectra-wordmark.png" alt="" className="shell-wordmark" height={28} />
      </button>
      <span aria-hidden="true" className="shell-header-divider h-6 w-px shrink-0 bg-vx-line-strong" />
      {switcher}
      {kind === 'delivery' ? (
        <span data-ws="delivery" className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-[6px] w-[6px] rounded-vx-full bg-vx-accent" />
          <VxBadge variant="neutral">{t('shell.header.roadmapPreview')}</VxBadge>
        </span>
      ) : null}
      <div className="shell-header-search flex min-w-0 flex-1 justify-center">
        <SearchTrigger onOpen={onOpenPalette} />
      </div>
      {bell}
      {avatar}
    </header>
  );
}
