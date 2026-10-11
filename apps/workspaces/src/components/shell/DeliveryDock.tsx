'use client';

import { useT } from '@vectra/ui';
import { NavLink } from './NavLink';
import type { NavProps } from './RailNav';

export function DeliveryDock({ items, slug, activeKey }: NavProps) {
  const { t } = useT();
  return (
    <div className="shell-dock">
      <nav aria-label={t('shell.a11y.primaryNav')} className="shell-dock-nav">
        {items.map((item) => (
          <NavLink key={item.key} item={item} slug={slug} active={item.key === activeKey} variant="dock" />
        ))}
      </nav>
    </div>
  );
}
