'use client';

import { Plus } from 'lucide-react';
import { VxButton, VxTooltip, useT } from '@vectra/ui';
import { NavLink } from './NavLink';
import type { NavProps } from './RailNav';

export function TopbarNav({ items, slug, activeKey }: NavProps) {
  const { t } = useT();
  return (
    <div className="shell-subbar">
      <div data-slot="spedition-modes" />
      <nav aria-label={t('shell.a11y.primaryNav')}>
        {items.map((item) => (
          <NavLink key={item.key} item={item} slug={slug} active={item.key === activeKey} variant="tab" />
        ))}
      </nav>
      <div style={{ flex: 1 }} />
      <VxTooltip content={t('shell.nav.newShipmentTip')} side="bottom">
        <VxButton variant="primary" size="md" disabled leftIcon={<Plus size={16} strokeWidth={1.75} />}>
          {t('shell.nav.newShipment')}
        </VxButton>
      </VxTooltip>
    </div>
  );
}
