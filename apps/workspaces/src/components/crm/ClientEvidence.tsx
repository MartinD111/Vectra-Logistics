'use client';

import { Mail, Truck } from 'lucide-react';
import { VxEmptyState } from '@vectra/ui';
import type { ClientDashboardProjection } from '@/lib/api/crm.api';
import { useClientEmails, useClientLoads } from '@/lib/hooks/useCrm';
import { ClientRiskStatus, formatClientMoney } from './ClientRiskStatus';

function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unavailable' : parsed.toLocaleString();
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0">
      <dt className="text-vx-label text-vx-ink-2">{label}</dt>
      <dd className="mt-1 text-vx-body font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function ClientCreditOverview({ client }: { client: ClientDashboardProjection }) {
  const { client: record, risk, metrics } = client;
  const available = risk.tier !== 'unavailable' && Number.isFinite(record.credit_limit)
    && Number.isFinite(record.outstanding_balance)
    ? record.credit_limit - record.outstanding_balance : null;
  const days = metrics.dso_days?.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return (
    <div className="min-w-0 space-y-4 text-vx-ink [overflow-wrap:anywhere]">
      <section aria-label="Credit risk" className="rounded-vx-md border border-vx-line bg-vx-surface-2 p-4">
        <ClientRiskStatus risk={risk} />
        {risk.blocked ? (
          <p className="mt-2 text-vx-body font-semibold text-vx-risk-r-fg">
            Assignments are blocked. The server checks credit again when you assign a load.
          </p>
        ) : risk.tier === 'unavailable' ? (
          <p className="mt-2 text-vx-body">Credit status cannot be verified from these records.</p>
        ) : null}
      </section>
      <dl className="grid grid-cols-2 gap-4 rounded-vx-md border border-vx-line bg-vx-surface p-4">
        <Metric label="Credit used" value={formatClientMoney(record.outstanding_balance)} />
        <Metric label="Credit limit" value={formatClientMoney(record.credit_limit)} />
        <Metric label={risk.blocked ? 'Limit minus balance' : 'Credit available'} value={formatClientMoney(available)} />
        <Metric label="Open loads" value={metrics.open_load_count} />
        <Metric label="Average days to pay" value={days ? `${days} days` : 'No paid invoices'} />
        <Metric label="Last email" value={metrics.last_email_at ? date(metrics.last_email_at) : 'No synced sent mail'} />
      </dl>
    </div>
  );
}

function EvidenceLoading({ label }: { label: string }) {
  return <p role="status" className="py-6 text-vx-body text-vx-ink-2">Loading {label}…</p>;
}

export function EmailEvidence({ clientId }: { clientId: string }) {
  const query = useClientEmails(clientId);
  if (query.isLoading) return <EvidenceLoading label="synced sent mail" />;
  if (query.isError) {
    return <VxEmptyState variant="error" title="Email evidence could not load"
      body="Try again to view synced mail from Outlook." onRetry={() => void query.refetch()} />;
  }
  if (!query.data) {
    return <VxEmptyState variant="empty" title="Email evidence is unavailable" body="No email result was returned." />;
  }

  const { emails, source } = query.data;
  const sync = source.last_sync_at ? ` Last sync: ${date(source.last_sync_at)}.` : '';
  if (!emails.length) {
    return <VxEmptyState variant="empty" title="No synced sent mail"
      body={source.message + sync} className="[overflow-wrap:anywhere]" />;
  }
  return (
    <div className="min-w-0 space-y-3 text-vx-ink [overflow-wrap:anywhere]">
      <p className="text-vx-label text-vx-ink-2">{source.message}{sync}</p>
      <ol aria-label="Synced sent mail" className="space-y-3">
        {emails.map(email => (
          <li key={email.id} className="rounded-vx-md border border-vx-line p-3">
            <div className="flex items-start gap-2">
              <Mail size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-vx-ink-2" />
              <p className="min-w-0 text-vx-body font-semibold">{email.subject || 'No subject'}</p>
            </div>
            <p className="mt-1 text-vx-label text-vx-ink-2">
              {date(email.received_at)} · To {email.recipient_emails.join(', ') || 'unavailable'}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-vx-body text-vx-ink-2">
              {email.body_preview || 'No preview was stored.'}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LoadEvidence({ clientId }: { clientId: string }) {
  const query = useClientLoads(clientId);
  if (query.isLoading) return <EvidenceLoading label="linked loads" />;
  if (query.isError) {
    return <VxEmptyState variant="error" title="Load evidence could not load"
      body="Try again to view linked dispatch records." onRetry={() => void query.refetch()} />;
  }
  if (!query.data) {
    return <VxEmptyState variant="empty" title="Load evidence is unavailable" body="No load result was returned." />;
  }

  const { loads, open_count: openCount } = query.data;
  const summary = `${openCount} open linked load${openCount === 1 ? '' : 's'}.`;
  if (!loads.length) {
    return <VxEmptyState variant="empty" title={openCount ? 'Load details unavailable' : 'No linked loads'}
      body={openCount ? summary : 'There are no dispatch records linked to this client.'} />;
  }
  return (
    <div className="min-w-0 space-y-3 text-vx-ink [overflow-wrap:anywhere]">
      <p className="text-vx-label text-vx-ink-2">{summary}</p>
      <ol aria-label="Linked loads" className="space-y-2">
        {loads.map(load => (
          <li key={load.id} className="rounded-vx-md border border-vx-line p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <Truck size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-vx-ink-2" />
                <p className="min-w-0 font-mono text-vx-body font-semibold">{load.load_number}</p>
              </div>
              <p className="text-vx-body tabular-nums">
                <span className="sr-only">Agreed rate </span>{formatClientMoney(load.agreed_rate)}
              </p>
            </div>
            <p className="mt-1 text-vx-label text-vx-ink-2">
              {load.status || 'Status unavailable'} · Updated {date(load.updated_at)}
            </p>
            <p className="mt-1 text-vx-label text-vx-ink-2">Collection: {load.collection_id}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
