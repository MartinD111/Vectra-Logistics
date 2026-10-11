'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
  type NotificationRecord,
} from '@vectra/data';
import { VxBadge, VxButton, VxIconButton, VxSkeleton, useT } from '@vectra/ui';
import { buildWsHref, legacyTarget } from '../../lib/shell/wsPath';

type Translate = ReturnType<typeof useT>['t'];

/** Accessible name of the bell trigger; carries only the real unread count. */
export function bellLabel(t: Translate, unread: number): string {
  return unread > 0 ? t('shell.bell.labelUnread', { count: unread }) : t('shell.bell.label');
}

/** Visible badge text: counts above 99 collapse to the overflow label. */
export function bellBadgeText(t: Translate, unread: number): string {
  return unread > 99 ? t('shell.bell.overflow') : String(unread);
}

/**
 * Maps a server-provided flat notification link to a workspace-scoped target.
 * Only single-slash relative paths on the legacy allowlist navigate; everything else is null.
 */
export function toBellHref(link: string | null | undefined, slug: string | null): string | null {
  if (!link || !slug) return null;
  if (!link.startsWith('/') || link.startsWith('//')) return null;
  let url: URL;
  try {
    url = new URL(link, 'http://shell.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'http://shell.invalid') return null;
  return legacyTarget(url.pathname, url.search, url.hash, slug);
}

export interface NotificationPanelViewProps {
  state: 'loading' | 'error' | 'ready';
  items: NotificationRecord[];
  unread: number;
  formatTime: (iso: string) => string;
  onItemClick: (item: NotificationRecord) => void;
  onRetry: () => void;
  onViewAll?: () => void;
  onMarkAll?: () => void;
}

export function NotificationPanelView({
  state,
  items,
  unread,
  formatTime,
  onItemClick,
  onRetry,
  onViewAll,
}: NotificationPanelViewProps) {
  const { t } = useT();
  return (
    <div className="flex max-h-[420px] w-[360px] max-w-[calc(100vw-16px)] flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-vx-line">
        <h2 className="text-vx-body font-semibold text-vx-ink">{t('shell.bell.label')}</h2>
        {unread > 0 ? <VxBadge variant="count">{bellBadgeText(t, unread)}</VxBadge> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={state === 'loading' ? true : undefined}>
        {state === 'loading'
          ? [0, 1, 2, 3].map((i) => (
              <div key={i} className="flex h-14 flex-col justify-center gap-2 px-4">
                <VxSkeleton width="70%" />
                <VxSkeleton width="40%" />
              </div>
            ))
          : null}
        {state === 'error' ? (
          <div className="flex flex-col items-start gap-3 px-4 py-6">
            <p className="text-vx-body text-vx-ink-2">{t('shell.bell.error')}</p>
            <VxButton variant="secondary" onClick={onRetry}>
              {t('common.action.tryAgain')}
            </VxButton>
          </div>
        ) : null}
        {state === 'ready' && items.length === 0 ? (
          <div className="px-4 py-6">
            <p className="text-vx-body font-semibold text-vx-ink">{t('shell.bell.emptyTitle')}</p>
            <p className="text-vx-body text-vx-ink-2">{t('shell.bell.emptyBody')}</p>
          </div>
        ) : null}
        {state === 'ready'
          ? items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onItemClick(item)}
                className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
              >
                {!item.is_read ? (
                  <span data-unread-dot="true" aria-hidden="true" className="h-2 w-2 shrink-0 rounded-vx-full bg-vx-accent" />
                ) : (
                  <span aria-hidden="true" className="h-2 w-2 shrink-0" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={item.is_read ? 'truncate text-vx-body text-vx-ink' : 'truncate text-vx-body font-semibold text-vx-ink'}>
                    {item.title}
                  </span>
                  <span className="text-vx-label text-vx-ink-2">{formatTime(item.created_at)}</span>
                </span>
              </button>
            ))
          : null}
      </div>
      {onViewAll ? (
        <div className="border-t border-vx-line px-4 py-3">
          <button type="button" onClick={onViewAll} className="text-vx-body font-semibold text-vx-ink hover:underline">
            {t('shell.bell.viewAll')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export interface ShellNotificationBellProps {
  slug: string | null;
  compact?: boolean;
  onNavigate: (href: string) => void;
}

export function ShellNotificationBell({ slug, onNavigate }: ShellNotificationBellProps) {
  const { t, formatDate } = useT();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const list = useNotifications();
  const counter = useUnreadCount();
  const markRead = useMarkNotificationRead();
  const unread = counter.data?.count ?? 0;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      const wrapper = wrapperRef.current;
      if (wrapper && event.target instanceof Node && !wrapper.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const label = bellLabel(t, unread);
  const state = list.isError ? 'error' : list.isLoading ? 'loading' : 'ready';

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          close();
        }
      }}
    >
      <VxIconButton
        ref={triggerRef}
        aria-label={label}
        tooltip={false}
        size="lg"
        className="relative vx-touch"
        aria-haspopup="dialog"
        aria-expanded={open}
        icon={<Bell size={20} strokeWidth={1.75} />}
        onClick={() => setOpen((v) => !v)}
      />
      {unread > 0 ? (
        <span
          data-bell-dot="true"
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 h-2 w-2 rounded-vx-full bg-vx-danger ring-2 ring-vx-surface"
        />
      ) : null}
      {open ? (
        <div
          role="dialog"
          aria-label={label}
          className="absolute right-0 top-full z-40 mt-2 overflow-hidden rounded-vx-lg border border-vx-line bg-vx-surface shadow-vx-2"
        >
          <NotificationPanelView
            state={state}
            items={list.data ?? []}
            unread={unread}
            formatTime={(iso) => formatDate(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' })}
            onRetry={() => void list.refetch()}
            onViewAll={slug ? () => { setOpen(false); onNavigate(buildWsHref(slug, '/notifications')); } : undefined}
            onItemClick={(item) => {
              if (!item.is_read) markRead.mutate(item.id);
              const target = toBellHref(item.link, slug);
              if (target) {
                setOpen(false);
                onNavigate(target);
              }
            }}
          />
        </div>
      ) : null}
    </span>
  );
}

export default ShellNotificationBell;
