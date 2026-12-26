'use client';

import Link from 'next/link';
import { AlertTriangle, Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import { VxButton, VxCard, VxEmptyState } from '@vectra/ui';
import {
  useMarkAllRead, useMarkNotificationRead, useNotifications,
} from '@vectra/data';

function fmt(iso: string) {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

export default function NotificationsPage() {
  const { data, isLoading, error, refetch } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllRead();

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-accent">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="text-vx-display font-semibold text-vx-ink">Notifications</h1>
          </div>
          <VxButton
            type="button"
            variant="secondary"
            size="lg"
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
            leftIcon={<CheckCheck className="h-4 w-4" />}
          >
            Mark all read
          </VxButton>
        </div>

        {isLoading && (
          <p role="status" className="flex items-center gap-2 py-8 text-vx-body text-vx-ink-2">
            <Loader2 className="h-4 w-4 animate-vx-spin" aria-hidden="true" /> Loading…
          </p>
        )}

        {error && (
          <VxCard className="border-vx-risk-r-dot bg-vx-risk-r-bg text-vx-risk-r-fg">
            <VxEmptyState
              headingAs="h2"
              variant="error"
              title="Notifications could not load"
              body="We couldn’t load your notifications. Check your connection and try again."
              icon={<AlertTriangle className="h-8 w-8 text-vx-risk-r-fg" aria-hidden="true" />}
              onRetry={() => void refetch()}
            />
          </VxCard>
        )}

        {data && data.length === 0 && (
          <VxCard variant="raised">
            <VxEmptyState
              headingAs="h2"
              variant="empty"
              title="No notifications yet"
              body="Load updates, invitations, and approvals will appear here."
            />
          </VxCard>
        )}

        <ul className="space-y-2">
          {data?.map((n) => {
            const inner = (
              <VxCard
                padding="md"
                className={`flex items-start gap-3 transition-colors hover:bg-vx-surface-2 ${!n.is_read ? 'border-vx-accent' : ''}`}
              >
                <div
                  aria-hidden="true"
                  className={`mt-2 h-2 w-2 shrink-0 rounded-vx-full ${n.is_read ? 'bg-vx-line-strong' : 'bg-vx-accent'}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-vx-ink">{n.title}</p>
                  {n.body && <p className="mt-1 text-vx-body text-vx-ink-2">{n.body}</p>}
                  <p className="mt-2 text-vx-label text-vx-ink-3">{fmt(n.created_at)}</p>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    aria-label={`Mark notification ${n.title} as read`}
                    onClick={(e) => { e.preventDefault(); markRead.mutate(n.id); }}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                    title="Mark read"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </VxCard>
            );
            return (
              <li key={n.id}>
                {n.link ? (
                  <Link href={n.link} onClick={() => { if (!n.is_read) markRead.mutate(n.id); }}>{inner}</Link>
                ) : inner}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
