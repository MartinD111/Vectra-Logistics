'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Mail, Truck } from 'lucide-react';
import { VxButton, VxDrawer, VxEmptyState, VxRiskBadge, VxSheet, VxTabs } from '@vectra/ui';
import type { ClientDashboardProjection } from '@/lib/api/crm.api';
import { useClientEmails, useClientLoads } from '@/lib/hooks/useCrm';

type DrawerTab = 'overview' | 'emails' | 'loads';

export interface ClientRiskDrawerProps {
  client: ClientDashboardProjection | null;
  open: boolean;
  slug: string;
  onClose: () => void;
}

function money(value: number | null): string {
  return value === null ? 'Unavailable' : new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
}

function date(value: string | null): string {
  if (!value) return 'No recorded activity';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unavailable' : parsed.toLocaleString();
}

function riskTier(tier: ClientDashboardProjection['risk']['tier']): 'g' | 'a' | 'r' {
  return tier === 'green' ? 'g' : tier === 'amber' ? 'a' : 'r';
}

function EvidenceLoading({ label }: { label: string }) {
  return <p role="status" className="py-6 text-vx-body text-vx-ink-2">Loading {label}…</p>;
}

function EmailEvidence({ clientId }: { clientId: string }) {
  const query = useClientEmails(clientId);
  if (query.isLoading) return <EvidenceLoading label="synced sent mail" />;
  if (query.isError) return <VxEmptyState variant="error" title="Email evidence could not load" body="Try again to view persisted Outlook metadata." onRetry={() => void query.refetch()} />;
  if (!query.data) return <VxEmptyState variant="empty" title="Email evidence is unavailable" body="No email result was returned." />;
  const { emails, source } = query.data;
  if (!emails.length) return <VxEmptyState variant="empty" title="No synced sent mail" body={source.message} />;
  return <div className="space-y-3"><p className="text-vx-label text-vx-ink-2">{source.message}{source.last_sync_at ? ` Last sync: ${date(source.last_sync_at)}.` : ''}</p><ol className="space-y-3">{emails.map((email) => <li key={email.id} className="rounded-vx-md border border-vx-line p-3"><div className="flex items-start gap-2"><Mail size={16} className="mt-0.5 shrink-0 text-vx-ink-2" /><div className="min-w-0"><p className="font-semibold text-vx-body">{email.subject || 'No subject'}</p><p className="mt-1 text-vx-label text-vx-ink-2">{date(email.received_at)} · To {email.recipient_emails.join(', ') || 'unavailable'}</p>{email.body_preview ? <p className="mt-2 whitespace-pre-wrap text-vx-body text-vx-ink-2">{email.body_preview}</p> : <p className="mt-2 text-vx-body text-vx-ink-2">No preview was stored.</p>}</div></div></li>)}</ol></div>;
}

function LoadEvidence({ clientId }: { clientId: string }) {
  const query = useClientLoads(clientId);
  if (query.isLoading) return <EvidenceLoading label="linked loads" />;
  if (query.isError) return <VxEmptyState variant="error" title="Load evidence could not load" body="Try again to view linked dispatch records." onRetry={() => void query.refetch()} />;
  if (!query.data) return <VxEmptyState variant="empty" title="Load evidence is unavailable" body="No load result was returned." />;
  if (!query.data.loads.length) return <VxEmptyState variant="empty" title="No linked loads" body={`The authoritative projection reports ${query.data.open_count} open linked loads.`} />;
  return <div className="space-y-3"><p className="text-vx-label text-vx-ink-2">{query.data.open_count} open linked load{query.data.open_count === 1 ? '' : 's'}.</p><ol className="space-y-2">{query.data.loads.map((load) => <li key={load.id} className="flex items-center justify-between gap-3 rounded-vx-md border border-vx-line p-3"><div className="min-w-0"><p className="font-mono text-vx-body font-semibold">{load.load_number}</p><p className="mt-1 text-vx-label text-vx-ink-2">{load.status ?? 'Status unavailable'} · Updated {date(load.updated_at)}</p></div><span className="shrink-0 text-vx-body text-vx-ink-2">{money(load.agreed_rate)}</span></li>)}</ol></div>;
}

function DetailContent({ client, slug, onClose }: { client: ClientDashboardProjection; slug: string; onClose: () => void }) {
  const [tab, setTab] = useState<DrawerTab>('overview');
  const fullPageHref = `/w/${encodeURIComponent(slug)}/clients/${encodeURIComponent(client.client.id)}`;
  const overview = <div className="space-y-5 pt-4"><section className={`rounded-vx-md border p-4 ${client.risk.tier === 'red' ? 'border-vx-risk-r-dot bg-vx-risk-r-bg' : client.risk.tier === 'amber' ? 'border-vx-risk-a-dot bg-vx-risk-a-bg' : 'border-vx-line bg-vx-surface-2'}`}><div className="flex items-center gap-2"><VxRiskBadge tier={riskTier(client.risk.tier)} reason={client.risk.reason} /><h3 className="text-vx-heading font-semibold">Credit risk: {client.risk.tier}</h3></div><p className="mt-2 text-vx-body">{client.risk.reason}</p>{client.risk.blocked ? <p className="mt-2 text-vx-label font-semibold text-vx-risk-r-fg">The server currently reports this client as blocked. Assignment policy is enforced by the backend at action time.</p> : client.risk.tier === 'unavailable' ? <p className="mt-2 text-vx-label font-semibold">No safe status can be inferred while credit data is unavailable.</p> : null}</section><dl className="grid grid-cols-2 gap-3 text-vx-body"><div><dt className="text-vx-label text-vx-ink-2">Credit used</dt><dd className="font-semibold">{money(client.client.outstanding_balance)}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Credit available</dt><dd className="font-semibold">{money(client.client.credit_limit - client.client.outstanding_balance)}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Average days to pay</dt><dd className="font-semibold">{client.metrics.dso_days === null ? 'Unavailable — no paid invoices' : `${client.metrics.dso_days} days`}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Open loads</dt><dd className="font-semibold">{client.metrics.open_load_count}</dd></div><div className="col-span-2"><dt className="text-vx-label text-vx-ink-2">Last email</dt><dd className="font-semibold">{date(client.metrics.last_email_at)}</dd></div></dl><a href={fullPageHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-vx-body font-semibold text-vx-accent hover:underline">Open full page <ExternalLink size={15} /></a></div>;
  return <div><div className="mb-3 flex justify-end sm:hidden"><VxButton variant="ghost" size="sm" onClick={onClose}>Close</VxButton></div><VxTabs aria-label="Client evidence" idBase={`client-${client.client.id}`} value={tab} onValueChange={(value) => setTab(value as DrawerTab)} tabs={[{ id: 'overview', label: 'Overview', panel: overview }, { id: 'emails', label: 'Emails', panel: <div className="pt-4"><EmailEvidence clientId={client.client.id} /></div> }, { id: 'loads', label: 'Loads', panel: <div className="pt-4"><LoadEvidence clientId={client.client.id} /></div> }]} /></div>;
}

export function ClientRiskDrawer({ client, open, slug, onClose }: ClientRiskDrawerProps) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  if (!client) return null;
  const content = <DetailContent client={client} slug={slug} onClose={onClose} />;
  return mobile ? <VxSheet open={open} onClose={onClose} title={client.client.name} className="max-h-[90dvh]">{content}</VxSheet> : <VxDrawer open={open} onClose={onClose} title={client.client.name} width="md">{content}</VxDrawer>;
}
