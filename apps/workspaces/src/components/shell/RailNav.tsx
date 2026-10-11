'use client';

import { VxTooltip, useT } from '@vectra/ui';
import type { NavItemDef } from '../../lib/shell/navModel';
import { NavLink } from './NavLink';

export interface NavProps {
  items: readonly NavItemDef[];
  slug: string;
  activeKey: string | null;
}

export function RailNav({ items, slug, activeKey }: NavProps) {
  const { t } = useT();
  return (
    <nav aria-label={t('shell.a11y.primaryNav')} className="shell-rail">
      {items.map((item, index) => (
        <VxTooltip key={item.key} side="right" content={`${t(item.labelKey)}  Alt+${index + 1}`}>
          <NavLink item={item} slug={slug} active={item.key === activeKey} variant="rail" />
        </VxTooltip>
      ))}
    </nav>
  );
}
