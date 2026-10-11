'use client';

import Link from 'next/link';
import { VxSheet, useT, type VxWorkspaceKind } from '@vectra/ui';
import type { NavItemDef } from '../../lib/shell/navModel';
import { buildWsHref } from '../../lib/shell/wsPath';

export interface MoreSheetProps {
  open: boolean;
  onClose: () => void;
  items: readonly NavItemDef[];
  slug: string;
  activeKey: string | null;
  workspaceKind?: VxWorkspaceKind;
  renderInline?: boolean;
}

export function MoreSheet({ open, onClose, items, slug, activeKey, workspaceKind, renderInline }: MoreSheetProps) {
  const { t } = useT();
  return (
    <VxSheet open={open} onClose={onClose} title={t('shell.nav.more')} workspaceKind={workspaceKind} renderInline={renderInline}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeKey;
          return (
            <li key={item.key}>
              <Link
                href={buildWsHref(slug, item.path)}
                aria-current={active ? 'page' : undefined}
                onClick={onClose}
                className={
                  active
                    ? 'flex items-center gap-3 h-12 px-3 rounded-vx-md bg-vx-accent-soft text-vx-ink font-semibold'
                    : 'flex items-center gap-3 h-12 px-3 rounded-vx-md text-vx-ink-2'
                }
              >
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" className={active ? 'text-vx-accent' : undefined} />
                <span>{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </VxSheet>
  );
}
