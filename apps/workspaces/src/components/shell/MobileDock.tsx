'use client';

import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useT, type VxWorkspaceKind } from '@vectra/ui';
import { splitForMobileDock } from '../../lib/shell/navModel';
import { MoreSheet } from './MoreSheet';
import { NavLink } from './NavLink';
import type { NavProps } from './RailNav';

export interface MobileDockProps extends NavProps {
  kind: VxWorkspaceKind;
  renderInlineSheet?: boolean;
  defaultOpen?: boolean;
}

export function MobileDock({ items, slug, activeKey, kind, renderInlineSheet, defaultOpen }: MobileDockProps) {
  const { t } = useT();
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const { primary, overflow } = splitForMobileDock(items);
  const overflowActive = overflow.some((item) => item.key === activeKey);
  return (
    <>
      <nav aria-label={t('shell.a11y.primaryNav')} className="shell-mobile-dock">
        {primary.map((item) => (
          <NavLink key={item.key} item={item} slug={slug} active={item.key === activeKey} variant="mobile" />
        ))}
        {overflow.length > 0 ? (
          <button
            type="button"
            className="shell-mobile-slot"
            aria-haspopup="dialog"
            aria-expanded={open}
            data-active={overflowActive ? 'true' : undefined}
            onClick={() => setOpen(true)}
          >
            <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{t('shell.nav.more')}</span>
          </button>
        ) : null}
      </nav>
      {overflow.length > 0 ? (
        <MoreSheet
          open={open}
          onClose={() => setOpen(false)}
          items={overflow}
          slug={slug}
          activeKey={activeKey}
          workspaceKind={kind}
          renderInline={renderInlineSheet}
        />
      ) : null}
    </>
  );
}
