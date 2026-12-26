'use client';

import { ArrowUpRight, LogOut, Moon } from 'lucide-react';
import { VxAvatar, VxMenu, crossAppUrl, useT, type VxMenuEntry } from '@vectra/ui';
import { EXTRAS } from '../../lib/shell/navModel';
import { buildWsHref } from '../../lib/shell/wsPath';

export interface AvatarMenuProps {
  name: string;
  email: string;
  companyName: string;
  slug: string | null;
  isDark: boolean;
  compact?: boolean;
  triggerVariant?: 'avatar' | 'pill';
  defaultOpen?: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onNavigate: (href: string) => void;
}

const ICON = { size: 16, strokeWidth: 1.75 } as const;

export function AvatarMenu({
  name,
  email,
  companyName,
  slug,
  isDark,
  compact,
  triggerVariant = 'avatar',
  defaultOpen,
  onToggleTheme,
  onSignOut,
  onNavigate,
}: AvatarMenuProps) {
  const { t } = useT();
  const entries: VxMenuEntry[] = [];

  EXTRAS.forEach((extra) => {
    const Icon = extra.icon;
    if (extra.external) {
      entries.push({
        type: 'item',
        id: extra.key,
        label: t(extra.labelKey),
        href: crossAppUrl('cmr', '/'),
        external: true,
        content: (
          <>
            <span aria-hidden="true" className="shrink-0 text-vx-ink-2"><Icon {...ICON} /></span>
            <span className="min-w-0 flex-1 truncate">
              {t(extra.labelKey)}
              <span className="sr-only"> {t('shell.nav.newTab')}</span>
            </span>
            <ArrowUpRight {...ICON} aria-hidden className="shrink-0 text-vx-ink-2" />
          </>
        ),
      });
      return;
    }
    if (!slug || !extra.path) return;
    const href = buildWsHref(slug, extra.path);
    const externalUrl = extra.externalUrl;
    entries.push({
      type: 'item',
      id: extra.key,
      label: t(extra.labelKey),
      icon: <Icon {...ICON} />,
      onSelect: externalUrl
        ? () => {
            if (typeof window !== 'undefined') {
              window.open(externalUrl, '_blank', 'noopener,noreferrer');
            }
          }
        : () => onNavigate(href),
    });
  });

  entries.push({ type: 'separator', id: 'sep-theme' });
  entries.push({
    type: 'item',
    id: 'theme',
    label: t('shell.menu.darkTheme'),
    icon: <Moon {...ICON} />,
    variant: 'checkbox',
    checked: isDark,
    keepOpen: true,
    onSelect: onToggleTheme,
    trailing: (
      <span
        aria-hidden="true"
        className={isDark ? 'flex h-5 w-9 items-center justify-end rounded-vx-full bg-vx-accent px-0.5' : 'flex h-5 w-9 items-center justify-start rounded-vx-full bg-vx-line-strong px-0.5'}
      >
        <span className="h-4 w-4 rounded-vx-full bg-vx-surface" />
      </span>
    ),
  });
  entries.push({ type: 'separator', id: 'sep-out' });
  entries.push({
    type: 'item',
    id: 'signout',
    label: t('shell.menu.signOut'),
    icon: <LogOut {...ICON} />,
    onSelect: onSignOut,
  });

  const header = (
    <div className="flex items-center gap-3">
      <VxAvatar name={name} size={40} decorative />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-vx-body font-semibold text-vx-ink">{name}</span>
        <span className="truncate text-vx-label text-vx-ink-2">{email}</span>
        <span className="truncate text-vx-label text-vx-ink-2">{companyName}</span>
      </div>
    </div>
  );

  return (
    <VxMenu
      trigger={
        triggerVariant === 'pill' ? (
          <button
            type="button"
            aria-label={t('shell.header.account')}
            className="launch-pill inline-flex h-10 items-center gap-2 rounded-vx-full border border-vx-line-strong py-1 pl-4 pr-1"
          >
            <span className="max-w-[105px] sm:max-w-[160px] truncate text-vx-body text-vx-ink">{name}</span>
            <VxAvatar name={name} size={32} decorative />
          </button>
        ) : (
          <button
            type="button"
            aria-label={t('shell.header.account')}
            className={compact ? 'vx-touch inline-flex h-11 w-11 items-center justify-center rounded-vx-full' : 'inline-flex h-10 w-10 items-center justify-center rounded-vx-full'}
          >
            <VxAvatar name={name} size={32} decorative />
          </button>
        )
      }
      label={t('shell.header.account')}
      header={header}
      entries={entries}
      align="end"
      defaultOpen={defaultOpen}
      panelClassName="w-[280px]"
    />
  );
}
