'use client';

import { useMemo, useState } from 'react';
import { VxEmptyState, VxKpiTile, VxRiskBadge, VxSearchInput } from '@vectra/ui';
import type { ClientDashboardProjection, ClientRiskTier } from '@/lib/api/crm.api';
import { useClientDashboards } from '@/lib/hooks/useCrm';
import { ClientRiskDrawer } from './ClientRiskDrawer';

type RiskFilter = 'all' | ClientRiskTier;
type ActivityFilter = 'all' | 'with-email' | 'without-email';

export interface ClientsWorkspaceProps { slug: string; }

const riskOrder: Record<ClientRiskTier, number> = { red: 0, amber: 1, unavailable: 2, green: 3 };
const eur = (value: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
const lastEmail = (value: string | null) => value ? new Date(value).toLocaleDateString() : 'No synced sent mail';
const badgeTier = (tier: ClientRiskTier): 'g' | 'a' | 'r' => tier === 'green' ? 'g' : tier === 'amber' ? 'a' : 'r';

function ClientRow({ row, selected, onSelect }: { row: ClientDashboardProjection; selected: boolean; onSelect: () => void }) {
  return <button type="button" onClick={onSelect} aria-selected={selected} className={`grid min-h-16 w-full grid-cols-[minmax(12rem,2fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_6rem_minmax(9rem,1fr)_8rem] items-center gap-3 border-b border-vx-line px-4 py-3 text-left hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent ${selected ? 'bg-vx-accent-soft' : ''}`}><span className="min-w-0"><span className="block truncate font-semibold text-vx-body">{row.client.name}</span><span className="block truncate text-vx-label text-vx-ink-2">{row.client.country}{row.client.vat_id ? ` · ${row.client.vat_id}` : ''}</span></span><span><VxRiskBadge tier={badgeTier(row.risk.tier)} reason={row.risk.reason} /></span><span className="text-vx-body">{eur(row.client.outstanding_balance)} / {eur(row.client.credit_limit)}</span><span className="text-vx-body">{row.metrics.open_load_count}</span><span className="text-vx-body text-vx-ink-2">{lastEmail(row.metrics.last_email_at)}</span><span className="truncate text-vx-body text-vx-ink-2">{row.client.responsible_employee_id ?? 'Unassigned'}</span></button>;
}

function ClientCard({ row, selected, onSelect }: { row: ClientDashboardProjection; selected: boolean; onSelect: () => void }) {
  return <button type="button" onClick={onSelect} aria-selected={selected} className={`w-full rounded-vx-md border border-vx-line p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent ${selected ? 'bg-vx-accent-soft' : 'bg-vx-surface'}`}><div className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block truncate font-semibold text-vx-body">{row.client.name}</span><span className="text-vx-label text-vx-ink-2">{row.client.country}</span></span><VxRiskBadge tier={badgeTier(row.risk.tier)} reason={row.risk.reason} /></div><dl className="mt-3 grid grid-cols-2 gap-3 text-vx-label"><div><dt className="text-vx-ink-2">Credit used</dt><dd className="mt-1 text-vx-body">{eur(row.client.outstanding_balance)}</dd></div><div><dt className="text-vx-ink-2">Open loads</dt><dd className="mt-1 text-vx-body">{row.metrics.open_load_count}</dd></div><div className="col-span-2"><dt className="text-vx-ink-2">Last email</dt><dd className="mt-1 text-vx-body">{lastEmail(row.metrics.last_email_at)}</dd></div></dl></button>;
}

export function ClientsWorkspace({ slug }: ClientsWorkspaceProps) {
  const clients = useClientDashboards();
  const [query, setQuery] = useState('');
  const [risk, setRisk] = useState<RiskFilter>('all');
  const [activity, setActivity] = useState<ActivityFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rows = clients.data ?? [];
  const filtered = useMemo(() => rows.filter((row) => {
    const haystack = `${row.client.name} ${row.client.country} ${row.client.vat_id ?? ''} ${row.client.email ?? ''}`.toLowerCase();
    return (!query || haystack.includes(query.toLowerCase())) && (risk === 'all' || row.risk.tier === risk) && (activity === 'all' || (activity === 'with-email' ? row.metrics.last_email_at !== null : row.metrics.last_email_at === null));
  }).sort((a, b) => riskOrder[a.risk.tier] - riskOrder[b.risk.tier] || (b.metrics.last_email_at ?? '').localeCompare(a.metrics.last_email_at ?? '') || a.client.name.localeCompare(b.client.name)), [rows, query, risk, activity]);
  const selected = rows.find((row) => row.client.id === selectedId) ?? null;
  const blocked = rows.filter((row) => row.risk.blocked).length;
  const openLoads = rows.reduce((total, row) => total + row.metrics.open_load_count, 0);
  return <section className="space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">CRM</p><h1 className="text-vx-display font-semibold text-vx-ink">Clients</h1><p className="mt-1 text-vx-body text-vx-ink-2">Authoritative credit and activity evidence for your workspace.</p></div></header><div className="grid gap-3 sm:grid-cols-3"><VxKpiTile label="Clients" value={rows.length} loading={clients.isLoading} /><VxKpiTile label="Credit blocks" value={blocked} loading={clients.isLoading} status={blocked ? <span className="text-vx-label text-vx-risk-r-fg">Review</span> : undefined} /><VxKpiTile label="Open loads" value={openLoads} loading={clients.isLoading} /></div><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><VxSearchInput value={query} onValueChange={setQuery} placeholder="Search clients" className="sm:max-w-md" /><div className="flex flex-wrap gap-2" aria-label="Client filters"><select value={risk} onChange={(event) => setRisk(event.target.value as RiskFilter)} className="h-9 rounded-vx-md border border-vx-line bg-vx-surface px-2 text-vx-body"><option value="all">All risks</option><option value="red">Blocked</option><option value="amber">Amber</option><option value="green">Green</option><option value="unavailable">Unavailable</option></select><select value={activity} onChange={(event) => setActivity(event.target.value as ActivityFilter)} className="h-9 rounded-vx-md border border-vx-line bg-vx-surface px-2 text-vx-body"><option value="all">All activity</option><option value="with-email">Has sent mail</option><option value="without-email">No sent mail</option></select></div></div>{clients.isError ? <VxEmptyState variant="error" title="Clients could not load" body="Try again to retrieve the current CRM projection." onRetry={() => void clients.refetch()} /> : clients.isLoading ? <p role="status" className="py-10 text-vx-body text-vx-ink-2">Loading clients…</p> : filtered.length === 0 ? <VxEmptyState variant="empty" title="No clients match these filters" body="Clear a filter or search to view the CRM list." /> : <><div role="listbox" aria-label="Clients" className="hidden overflow-x-auto rounded-vx-lg border border-vx-line bg-vx-surface md:block"><div className="grid grid-cols-[minmax(12rem,2fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_6rem_minmax(9rem,1fr)_8rem] gap-3 border-b border-vx-line bg-vx-surface-2 px-4 py-2 text-vx-label font-semibold text-vx-ink-2"><span>Client</span><span>Credit risk</span><span>Credit used</span><span>Open loads</span><span>Last email</span><span>Owner</span></div>{filtered.map((row) => <ClientRow key={row.client.id} row={row} selected={row.client.id === selectedId} onSelect={() => setSelectedId(row.client.id)} />)}</div><div role="listbox" aria-label="Clients" className="space-y-3 md:hidden">{filtered.map((row) => <ClientCard key={row.client.id} row={row} selected={row.client.id === selectedId} onSelect={() => setSelectedId(row.client.id)} />)}</div></>}<ClientRiskDrawer client={selected} open={selected !== null} slug={slug} onClose={() => setSelectedId(null)} /></section>;
}
