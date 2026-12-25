'use client';

import { AlertTriangle, Clock, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { assertSpecificLabel } from './guards';
import { VxBadge } from './VxBadge';
import { VxButton } from './VxButton';

interface VxEmptyStateBase {
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Heading level for document outline continuity (default `h3`; pass `h2` directly beneath a page `h1`). */
  headingAs?: 'h2' | 'h3';
}

/**
 * Discriminated union on variant. Only caller-supplied or dictionary strings are rendered: no prop
 * accepts an Error object or a raw API message, so the error variant can not leak server text.
 */
export type VxEmptyStateProps =
  | (VxEmptyStateBase & { variant: 'empty'; title: string; body: string })
  | (VxEmptyStateBase & { variant: 'roadmap'; title?: string; body?: string })
  | (VxEmptyStateBase & { variant: 'error'; title?: string; body?: string; onRetry?: () => void });

const ICON_CLASS = 'h-8 w-8 text-vx-ink-3';

export function VxEmptyState(props: VxEmptyStateProps) {
  const { t } = useT();
  const { variant, className } = props;

  let title: string;
  let body: string;
  let icon: ReactNode;
  let action: ReactNode = props.action;

  if (props.variant === 'empty') {
    assertSpecificLabel(props.title);
    assertSpecificLabel(props.body);
    title = props.title;
    body = props.body;
    icon = props.icon ?? <Inbox className={ICON_CLASS} strokeWidth={1.75} aria-hidden="true" />;
  } else if (props.variant === 'roadmap') {
    title = props.title ?? t('common.roadmap.title');
    body = props.body ?? t('common.roadmap.body');
    icon = props.icon ?? <Clock className={ICON_CLASS} strokeWidth={1.75} aria-hidden="true" />;
  } else {
    title = props.title ?? t('common.error.title');
    body = props.body ?? t('common.error.body');
    icon = props.icon ?? <AlertTriangle className={ICON_CLASS} strokeWidth={1.75} aria-hidden="true" />;
    if (!action && props.onRetry) {
      action = (
        <VxButton variant="secondary" onClick={props.onRetry}>
          {t('common.action.tryAgain')}
        </VxButton>
      );
    }
  }

  const Heading = props.headingAs ?? 'h3';

  return (
    <div role={variant === 'error' ? 'alert' : undefined} className={cn('flex flex-col items-center text-center py-12 gap-3', className)}>
      {icon}
      {variant === 'roadmap' ? <VxBadge variant="accent">{t('common.roadmap.badge')}</VxBadge> : null}
      <Heading className="text-vx-heading font-semibold text-vx-ink">{title}</Heading>
      <p className="text-vx-body text-vx-ink-2">{body}</p>
      {action}
    </div>
  );
}
