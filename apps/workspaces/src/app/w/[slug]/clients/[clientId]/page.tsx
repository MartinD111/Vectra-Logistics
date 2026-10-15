'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { VxEmptyState, VxRiskBadge } from '@vectra/ui';
import { useClientDashboard, useClientEmails, useClientLoads } from '@/lib/hooks/useCrm';

const money = (amount: number) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
}).format(amount);

function badgeTier(tier: 'green' | 'amber' | 'red' | 'unavailable'): 'g' | 'a' | 'r' {
  return tier === 'green' ? 'g' : tier === 'amber' ? 'a' : 'r';
}

function date(value: string | null): string {
  if (!value) return 'No recorded activity';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unavailable' : parsed.toLocaleString();
}

function EvidenceLoading({ label }: { label: string }) {
  return <p role="status" className="py-4 text-vx-body text-vx-ink-2">Loading {label}…</p>;
}

/** The workspace-local, read-only CRM destination. Assignment policy remains server-owned. */
export default function ClientPage() {
  const params = useParams<{ slug: string; clientId: string }>();
  const client = useClientDashboard(params.clientId);
  const emails = useClientEmails(params.clientId);
  const loads = useClientLoads(params.clientId);
  const back = `/w/${encodeURIComponent(params.slug)}/clients`;

  if (client.isLoading) return <main className="workspace-dashboard mx-auto max-w-7xl px-4 py-10 text-vx-body text-vx-ink-2">Loading client…</main>;
  if (client.isError || !client.data) return <main className="workspace-dashboard mx-auto max-w-7xl px-4 py-10"><VxEmptyState variant="error" title="Client could not load" body="The client may not belong to this workspace or is no longer available." action={<Link href={back} className="text-vx-accent underline">Back to clients</Link>} /></main>;

  const { client: record, metrics, risk } = client.data;
  return <main className="workspace-dashboard mx-auto w-full max-w-5xl space-y-5 px-4 py-6 lg:px-8">
    <Link href={back} className="text-vx-body font-semibold text-vx-accent hover:underline">← Back to clients</Link>
    <header><p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">CRM client</p><h1 className="text-vx-display font-semibold text-vx-ink">{record.name}</h1><p className="mt-1 text-vx-body text-vx-ink-2">{record.country}{record.vat_id ? ` · ${record.vat_id}` : ''}</p></header>
    <section className={`rounded-vx-lg border p-5 ${risk.tier === 'red' ? 'border-vx-risk-r-dot bg-vx-risk-r-bg' : risk.tier === 'amber' ? 'border-vx-risk-a-dot bg-vx-risk-a-bg' : 'border-vx-line bg-vx-surface'}`}><div className="flex flex-wrap items-center gap-2"><VxRiskBadge tier={badgeTier(risk.tier)} reason={risk.reason} /><h2 className="text-vx-heading font-semibold">Credit risk: {risk.tier}</h2></div><p className="mt-2 text-vx-body">{risk.reason}</p>{risk.blocked && <p className="mt-2 text-vx-label font-semibold text-vx-risk-r-fg">Assignment policy is enforced by the backend at action time.</p>}</section>
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Metric label="Credit used" value={`${money(record.outstanding_balance)} / ${money(record.credit_limit)}`} /><Metric label="Average days to pay" value={metrics.dso_days === null ? 'Unavailable — no paid invoices' : `${metrics.dso_days} days`} /><Metric label="Open loads" value={String(metrics.open_load_count)} /><Metric label="Last synced sent mail" value={metrics.last_email_at ? new Date(metrics.last_email_at).toLocaleString() : 'No synced sent mail'} /><Metric label="Email" value={record.email ?? 'Not recorded'} /><Metric label="Responsible employee" value={record.responsible_employee_id ?? 'Unassigned'} /></section>
    <section aria-labelledby="client-emails" className="rounded-vx-lg border border-vx-line bg-vx-surface p-5"><h2 id="client-emails" className="text-vx-heading font-semibold">Emails</h2>{emails.isLoading ? <EvidenceLoading label="synced sent mail" /> : emails.isError ? <VxEmptyState variant="error" title="Email evidence could not load" body="Try again to view persisted Outlook metadata." onRetry={() => void emails.refetch()} /> : !emails.data ? <VxEmptyState variant="empty" title="Email evidence is unavailable" body="No email result was returned." /> : !emails.data.emails.length ? <VxEmptyState variant="empty" title="No synced sent mail" body={emails.data.source.message} /> : <div className="mt-4 space-y-3"><p className="text-vx-label text-vx-ink-2">{emails.data.source.message}{emails.data.source.last_sync_at ? ` Last sync: ${date(emails.data.source.last_sync_at)}.` : ''}</p><ol className="space-y-3">{emails.data.emails.map((email) => <li key={email.id} className="rounded-vx-md border border-vx-line p-3"><p className="font-semibold text-vx-body">{email.subject || 'No subject'}</p><p className="mt-1 text-vx-label text-vx-ink-2">{date(email.received_at)} · To {email.recipient_emails.join(', ') || 'unavailable'}</p>{email.body_preview ? <p className="mt-2 whitespace-pre-wrap text-vx-body text-vx-ink-2">{email.body_preview}</p> : <p className="mt-2 text-vx-body text-vx-ink-2">No preview was stored.</p>}</li>)}</ol></div>}</section>
    <section aria-labelledby="client-loads" className="rounded-vx-lg border border-vx-line bg-vx-surface p-5"><h2 id="client-loads" className="text-vx-heading font-semibold">Loads</h2>{loads.isLoading ? <EvidenceLoading label="linked loads" /> : loads.isError ? <VxEmptyState variant="error" title="Load evidence could not load" body="Try again to view linked dispatch records." onRetry={() => void loads.refetch()} /> : !loads.data ? <VxEmptyState variant="empty" title="Load evidence is unavailable" body="No load result was returned." /> : !loads.data.loads.length ? <VxEmptyState variant="empty" title="No linked loads" body={`The authoritative projection reports ${loads.data.open_count} open linked loads.`} /> : <div className="mt-4 space-y-3"><p className="text-vx-label text-vx-ink-2">{loads.data.open_count} open linked load{loads.data.open_count === 1 ? '' : 's'}.</p><ol className="space-y-2">{loads.data.loads.map((load) => <li key={load.id} className="flex items-center justify-between gap-3 rounded-vx-md border border-vx-line p-3"><div className="min-w-0"><p className="font-mono text-vx-body font-semibold">{load.load_number}</p><p className="mt-1 text-vx-label text-vx-ink-2">{load.status ?? 'Status unavailable'} · Updated {date(load.updated_at)}</p><p className="mt-1 text-vx-label text-vx-ink-2">Collection: {load.collection_id}</p></div><span className="shrink-0 text-vx-body text-vx-ink-2">{load.agreed_rate === null ? 'Unavailable' : money(load.agreed_rate)}</span></li>)}</ol></div>}</section>
  </main>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-vx-md border border-vx-line bg-vx-surface p-4"><p className="text-vx-label text-vx-ink-2">{label}</p><p className="mt-1 break-words text-vx-body font-semibold">{value}</p></div>;
}
