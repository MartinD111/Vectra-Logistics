'use client';

import { Search } from 'lucide-react';
import { VxIconButton, VxKbd, useT } from '@vectra/ui';

export interface SearchTriggerProps {
  compact?: boolean;
  onOpen: () => void;
}

export function SearchTrigger({ compact, onOpen }: SearchTriggerProps) {
  const { t } = useT();
  if (compact) {
    return (
      <VxIconButton
        aria-label={t('shell.header.search')}
        size="lg"
        className="vx-touch"
        icon={<Search size={20} strokeWidth={1.75} />}
        onClick={onOpen}
      />
    );
  }
  return (
    <button type="button" className="shell-search" onClick={onOpen}>
      <Search size={16} strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1 truncate text-vx-body">{t('shell.header.searchPlaceholder')}</span>
      <VxKbd keys="Mod+K" />
    </button>
  );
}
