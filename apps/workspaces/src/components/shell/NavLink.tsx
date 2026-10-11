'use client';

import Link from 'next/link';
import { useT } from '@vectra/ui';
import type { NavItemDef } from '../../lib/shell/navModel';
import { buildWsHref } from '../../lib/shell/wsPath';

export interface NavLinkProps {
  item: NavItemDef;
  slug: string;
  active: boolean;
  variant: 'rail' | 'tab' | 'dock' | 'mobile';
  onNavigate?: () => void;
}

const CLASS = {
  rail: 'shell-rail-item',
  tab: 'shell-tab',
  dock: 'shell-dock-item',
  mobile: 'shell-mobile-slot',
} as const;

export function NavLink({ item, slug, active, variant, onNavigate }: NavLinkProps) {
  const { t } = useT();
  const Icon = item.icon;
  const label = variant === 'tab' ? t(item.labelKey) : t(item.shortKey);
  return (
    <Link
      href={buildWsHref(slug, item.path)}
      aria-current={active ? 'page' : undefined}
      className={CLASS[variant]}
      onClick={onNavigate}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}
