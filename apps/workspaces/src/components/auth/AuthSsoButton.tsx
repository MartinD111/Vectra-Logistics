'use client';

import { KeyRound } from 'lucide-react';
import { VxBadge, VxTooltip, useT } from '@vectra/ui';

// Inert until the Microsoft SSO phase: aria-disabled keeps it focusable for the tooltip; no handler.
export function AuthSsoButton() {
  const { t } = useT();
  return (
    <VxTooltip content={t('auth.sso.tooltip')} className="auth-sso-wrap">
      <button type="button" aria-disabled="true" className="auth-sso text-vx-body font-semibold">
        <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>{t('auth.sso.label')}</span>
        <VxBadge variant="neutral" className="ml-auto">
          {t('auth.sso.badge')}
        </VxBadge>
      </button>
    </VxTooltip>
  );
}
