'use client';

import { Check, ChevronsUpDown, LayoutGrid } from 'lucide-react';
import { VxBadge, VxMenu, VxSkeleton, useT, type PlainKey, type VxMenuEntry } from '@vectra/ui';
import type { WorkspaceKind, WorkspaceListItem } from '../../lib/api/tenantWorkspace.api';
import { KIND_ICON } from '../../lib/shell/navModel';
import { missingKinds } from '../../lib/shell/launch';

export interface WorkspaceSwitcherProps {
  kind: WorkspaceKind;
  currentSlug: string | null;
  workspaceName: string | null;
  workspaces: WorkspaceListItem[];
  state: 'loading' | 'error' | 'ready';
  isAdmin: boolean;
  compact?: boolean;
  defaultOpen?: boolean;
  onRetry: () => void;
  onSelectWorkspace: (slug: string) => void;
  onSetUpKind: (kind: WorkspaceKind) => void;
  onAllWorkspaces: () => void;
}

const KIND_NAME: Record<WorkspaceKind, PlainKey> = {
  dispatcher: 'shell.kind.name.dispatcher',
  spedition: 'shell.kind.name.spedition',
  delivery: 'shell.kind.name.delivery',
};

const KIND_DESC: Record<WorkspaceKind, PlainKey> = {
  dispatcher: 'shell.kind.desc.dispatcher',
  spedition: 'shell.kind.desc.spedition',
  delivery: 'shell.kind.desc.delivery',
};

const ICON_PROPS = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const;

export function WorkspaceSwitcher({
  kind,
  currentSlug,
  workspaceName,
  workspaces,
  state,
  isAdmin,
  compact,
  defaultOpen,
  onRetry,
  onSelectWorkspace,
  onSetUpKind,
  onAllWorkspaces,
}: WorkspaceSwitcherProps) {
  const { t } = useT();
  const KindIcon = KIND_ICON[kind];
  const entries: VxMenuEntry[] = [{ type: 'heading', id: 'title', label: t('shell.switcher.title') }];

  if (state === 'loading') {
    [0, 1, 2].forEach((i) =>
      entries.push({
        type: 'item',
        id: `loading-${i}`,
        label: t('common.loading.label'),
        disabled: true,
        content: (
          <span className="flex w-full items-center gap-3">
            <VxSkeleton shape="circle" />
            <span className="flex flex-1 flex-col gap-2">
              <VxSkeleton width="60%" />
              <VxSkeleton width="80%" />
            </span>
          </span>
        ),
      }),
    );
  } else if (state === 'error') {
    entries.push({
      type: 'item',
      id: 'error',
      label: t('shell.switcher.error'),
      disabled: true,
      content: <span className="text-vx-body text-vx-ink-2">{t('shell.switcher.error')}</span>,
    });
    entries.push({ type: 'item', id: 'retry', label: t('common.action.tryAgain'), onSelect: onRetry });
  } else {
    workspaces.forEach((ws) => {
      const Icon = KIND_ICON[ws.kind];
      const current = ws.slug === currentSlug;
      entries.push({
        type: 'item',
        id: `ws-${ws.id}`,
        label: ws.name,
        variant: 'radio',
        checked: current,
        workspaceKind: ws.kind,
        onSelect: () => onSelectWorkspace(ws.slug),
        content: (
          <span className="flex w-full min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-vx-md bg-vx-accent text-vx-accent-fg">
              <Icon {...ICON_PROPS} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold">{ws.name}</span>
                <VxBadge variant="neutral">{t(KIND_NAME[ws.kind])}</VxBadge>
              </span>
              <span className="truncate text-vx-label text-vx-ink-2">{t(KIND_DESC[ws.kind])}</span>
            </span>
            {current ? <Check size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-vx-accent" /> : null}
          </span>
        ),
      });
    });
    missingKinds(workspaces).forEach((missing) => {
      const Icon = KIND_ICON[missing];
      const kindName = t(KIND_NAME[missing]);
      if (missing === 'delivery') {
        entries.push({
          type: 'item',
          id: `missing-${missing}`,
          label: kindName,
          disabled: true,
          icon: <Icon {...ICON_PROPS} />,
          badge: <VxBadge variant="neutral">{t('shell.kind.roadmap')}</VxBadge>,
        });
      } else if (isAdmin) {
        entries.push({
          type: 'item',
          id: `missing-${missing}`,
          label: t('shell.switcher.setUp', { kind: kindName }),
          icon: <Icon {...ICON_PROPS} />,
          onSelect: () => onSetUpKind(missing),
        });
      } else {
        entries.push({
          type: 'item',
          id: `missing-${missing}`,
          label: t('shell.switcher.askAdmin', { kind: kindName }),
          disabled: true,
          icon: <Icon {...ICON_PROPS} />,
        });
      }
    });
  }

  entries.push({ type: 'separator', id: 'sep-all' });
  entries.push({
    type: 'item',
    id: 'all',
    label: t('shell.switcher.allWorkspaces'),
    icon: <LayoutGrid {...ICON_PROPS} />,
    onSelect: onAllWorkspaces,
  });

  const trigger = compact ? (
    <button
      type="button"
      aria-label={workspaceName ? `${t('shell.header.switcher')}: ${workspaceName}` : t('shell.header.switcher')}
      className="vx-touch inline-flex h-11 w-11 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-vx-sm bg-vx-accent text-vx-accent-fg">
        <KindIcon {...ICON_PROPS} />
      </span>
    </button>
  ) : (
    <button
      type="button"
      aria-label={workspaceName ? `${t('shell.header.switcher')}: ${workspaceName}` : t('shell.header.switcher')}
      className="inline-flex h-9 items-center gap-2 rounded-vx-md bg-vx-accent-soft px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-vx-sm bg-vx-accent text-vx-accent-fg">
        <KindIcon {...ICON_PROPS} />
      </span>
      {workspaceName ? (
        <span className="max-w-[200px] truncate text-vx-body font-semibold text-vx-ink">{workspaceName}</span>
      ) : (
        <VxSkeleton width={96} />
      )}
      <ChevronsUpDown size={16} strokeWidth={1.75} aria-hidden className="text-vx-ink-2" />
    </button>
  );

  return (
    <VxMenu
      trigger={trigger}
      label={t('shell.header.switcher')}
      entries={entries}
      defaultOpen={defaultOpen}
      panelClassName="w-[360px] max-w-[calc(100vw-16px)]"
    />
  );
}
