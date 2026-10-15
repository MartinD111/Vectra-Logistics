'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { VxEmptyState, VxRiskBadge } from '@vectra/ui';
import { useClientDashboard } from '@/lib/hooks/useCrm';

const money = (amount: number) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
}).format(amount);

function badgeTier(tier: 'green' | 'amber' | 'red' | 'unavailable'): 'g' | 'a' | 'r' {
  return tier === 'green' ? 'g' : tier === 'amber' ? 'a' : 'r';
}

/** The workspace-local, read-only CRM destination. Assignment policy remains server-owned. */
export default function ClientPage() {
  const params = useParams<{ slug: string; clientId: string }>();
  const client = useClientDashboard(params.clientId);
  const back = `/w/${encodeURIComponent(params.slug)}/clients`;

  if (client.isLoading) return <main className="workspace-dashboard mx-auto max-w-7xl px-4 py-10 text-vx-body text-vx-ink-2">Loading client…</main>;
  if (client.isError || !client.data) return <main className="workspace-dashboard mx-auto max-w-7xl px-4 py-10"><VxEmptyState variant="error" title="Client could not load" body="The client may not belong to this workspace or is no longer available." action={<Link href={back} className="text-vx-accent underline">Back to clients</Link>} /></main>;

  const { client: record, metrics, risk } = client.data;
  return <main className="workspace-dashboard mx-auto w-full max-w-5xl space-y-5 px-4 py-6 lg:px-8">
    <Link href={back} className="text-vx-body font-semibold text-vx-accent hover:underline">← Back to clients</Link>
    <header><p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">CRM client</p><h1 className="text-vx-display font-semibold text-vx-ink">{record.name}</h1><p className="mt-1 text-vx-body text-vx-ink-2">{record.country}{record.vat_id ? ` · ${record.vat_id}` : ''}</p></header>
    <section className={`rounded-vx-lg border p-5 ${risk.tier === 'red' ? 'border-vx-risk-r-dot bg-vx-risk-r-bg' : risk.tier === 'amber' ? 'border-vx-risk-a-dot bg-vx-risk-a-bg' : 'border-vx-line bg-vx-surface'}`}><div className="flex flex-wrap items-center gap-2"><VxRiskBadge tier={badgeTier(risk.tier)} reason={risk.reason} /><h2 className="text-vx-heading font-semibold">Credit risk: {risk.tier}</h2></div><p className="mt-2 text-vx-body">{risk.reason}</p>{risk.blocked && <p className="mt-2 text-vx-label font-semibold text-vx-risk-r-fg">Assignment policy is enforced by the backend at action time.</p>}</section>
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Metric label="Credit used" value={`${money(record.outstanding_balance)} / ${money(record.credit_limit)}`} /><Metric label="Average days to pay" value={metrics.dso_days === null ? 'Unavailable — no paid invoices' : `${metrics.dso_days} days`} /><Metric label="Open loads" value={String(metrics.open_load_count)} /><Metric label="Last synced sent mail" value={metrics.last_email_at ? new Date(metrics.last_email_at).toLocaleString() : 'No synced sent mail'} /><Metric label="Email" value={record.email ?? 'Not recorded'} /><Metric label="Responsible employee" value={record.responsible_employee_id ?? 'Unassigned'} /></section>
  </main>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-vx-md border border-vx-line bg-vx-surface p-4"><p className="text-vx-label text-vx-ink-2">{label}</p><p className="mt-1 break-words text-vx-body font-semibold">{value}</p></div>;
}
