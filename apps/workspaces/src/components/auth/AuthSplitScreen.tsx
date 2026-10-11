'use client';

import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { crossAppUrl, useT } from '@vectra/ui';

const LINK = 'inline-flex items-center gap-1 text-vx-label font-semibold text-vx-ink-2 hover:text-vx-ink';

export function AuthSplitScreen({ children }: { children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="auth-root" data-ws="dispatcher">
      <div className="auth-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/truck-hero.jpg" alt="" />
        <div className="auth-hero-text">
          <p className="text-vx-display font-semibold">{t('auth.hero.line1')}</p>
          <p className="text-vx-display font-semibold">{t('auth.hero.line2')}</p>
          <p className="auth-hero-sub text-vx-heading">{t('auth.hero.subtitle')}</p>
        </div>
      </div>
      <div className="auth-column">
        <div className="auth-topbar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/vectra-wordmark.png" alt={t('auth.wordmark.alt')} className="auth-wordmark h-7 w-auto" />
          <nav className="flex items-center gap-4">
            <a href={crossAppUrl('marketplace', '/board')} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t('auth.links.marketplace')}
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">{t('shell.nav.newTab')}</span>
            </a>
            <a href={crossAppUrl('cmr', '/')} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t('auth.links.cmr')}
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">{t('shell.nav.newTab')}</span>
            </a>
          </nav>
        </div>
        <div className="auth-form">{children}</div>
      </div>
    </div>
  );
}
