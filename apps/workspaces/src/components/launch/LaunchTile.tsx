'use client';

import { ArrowRight, Loader2 } from 'lucide-react';
import { VxBadge, VxKbd, useT } from '@vectra/ui';
import { KIND_ICON } from '../../lib/shell/navModel';
import type { Tile } from '../../lib/shell/launch';
import { LaunchThumbnail } from './LaunchThumbnail';

export interface LaunchTileProps {
  tile: Tile;
  onActivate: () => void;
}

export function LaunchTile({ tile, onActivate }: LaunchTileProps) {
  const { t } = useT();
  const { kind, state } = tile;
  const Icon = KIND_ICON[kind];
  const creating = state === 'creating';
  const askAdmin = state === 'askAdmin';
  const disabled = creating || askAdmin;
  const hintId = `launch-hint-${kind}`;

  return (
    <button
      type="button"
      className="launch-tile"
      data-ws={kind}
      data-last-used={tile.isLastUsed ? 'true' : undefined}
      aria-busy={creating ? 'true' : undefined}
      aria-disabled={disabled ? 'true' : undefined}
      aria-describedby={askAdmin ? hintId : undefined}
      onClick={() => {
        if (!creating) onActivate();
      }}
    >
      <LaunchThumbnail kind={kind} />
      <div className="flex flex-col gap-2 px-4 pb-4 pt-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-vx-md bg-vx-accent text-vx-accent-fg"
          >
            <Icon size={16} strokeWidth={1.75} />
          </span>
          <span className="text-vx-display font-semibold text-vx-ink">{t(`shell.kind.name.${kind}`)}</span>
          {kind === 'delivery' && <VxBadge>{t('launch.tile.roadmap')}</VxBadge>}
          {tile.isLastUsed && <VxBadge variant="accent">{t('launch.tile.lastUsed')}</VxBadge>}
        </div>
        <p className="min-h-[44px] text-vx-body text-vx-ink-2">{t(`shell.kind.desc.${kind}`)}</p>
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-vx-label text-vx-ink-2">
            {t('launch.tile.press')}
            <VxKbd keys={String(tile.key)} />
          </span>
          {creating ? (
            <span className="inline-flex items-center gap-2 text-vx-body font-semibold text-vx-ink-2">
              <Loader2 size={14} aria-hidden="true" className="animate-vx-spin" />
              {t('launch.cta.creating')}
            </span>
          ) : askAdmin ? (
            <>
              <span className="text-vx-body font-semibold text-vx-ink-2">{t('launch.cta.askAdmin')}</span>
              <span id={hintId} className="sr-only">
                {t('launch.askAdmin.hint')}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-vx-body font-semibold text-vx-accent">
              {state === 'setup' ? t('launch.cta.setup') : t('launch.cta.open')}
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
