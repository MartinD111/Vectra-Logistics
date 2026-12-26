'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { VxEmptyState, VxKpiTile, VxSearchInput } from '@vectra/ui';
import type { ClientDashboardProjection, ClientRiskTier } from '@/lib/api/crm.api';
import { useClientDashboards } from '@/lib/hooks/useCrm';
import { ClientRiskDrawer } from './ClientRiskDrawer';
import { ClientRiskStatus, formatClientMoney } from './ClientRiskStatus';

type RiskFilter = 'all' | ClientRiskTier;
type ActivityFilter = 'all' | 'with-email' | 'without-email';

export interface ClientsWorkspaceProps { slug: string; }

const riskOrder: Record<ClientRiskTier, number> = { red: 0, amber: 1, unavailable: 2, green: 3 };
const emptyRows: ClientDashboardProjection[] = [];
const rowLayout = 'grid gap-3 pl-4 pr-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.35fr)_minmax(0,3fr)]';
const metricLayout = 'grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)]';
const metricLabel = 'mb-1 text-vx-label text-vx-ink-2 lg:sr-only';
const filterStyle = 'min-h-11 min-w-0 rounded-vx-md border border-vx-line-strong bg-vx-surface px-2 text-vx-body text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatOwner(ownerId: string | null): string {
  if (!ownerId) return 'Unassigned';
  return UUID_RE.test(ownerId) ? 'Assigned' : ownerId;
}

function lastEmail(value: string | null): string {
  if (!value) return 'No synced sent mail';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleDateString();
}

function ClientRow({ row, onSelect }: { row: ClientDashboardProjection; onSelect: () => void }) {
  const riskId = useId();
  const { client, metrics } = row;

  return (
    <li className={`relative ${rowLayout} rounded-vx-md border border-vx-line bg-vx-surface py-4 text-vx-body text-vx-ink [overflow-wrap:anywhere] hover:bg-vx-surface-2 lg:items-center lg:rounded-none lg:border-0`}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-describedby={riskId}
        onClick={onSelect}
        className="min-h-11 min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-vx-accent"
      >
        <span className="sr-only">Review </span>
        <span className="block font-semibold">{client.name}</span>
        <span className="mt-1 block text-vx-label text-vx-ink-2">
          {client.country}{client.vat_id && ` · ${client.vat_id}`}
        </span>
        <ChevronRight className="absolute right-3 top-6 h-4 w-4 text-vx-ink-2 lg:top-1/2 lg:-translate-y-1/2" aria-hidden="true" />
      </button>
      <div id={riskId} className="min-w-0">
        <ClientRiskStatus risk={row.risk} />
      </div>
      <dl className={`${metricLayout} min-w-0 border-t border-vx-line pt-3 lg:items-center lg:border-0 lg:pt-0`}>
        <div>
          <dt className={metricLabel}>Credit used</dt>
          <dd className="tabular-nums">
            {formatClientMoney(client.outstanding_balance)}
            <span className="block text-vx-label text-vx-ink-2">Limit {formatClientMoney(client.credit_limit)}</span>
          </dd>
        </div>
        <div>
          <dt className={metricLabel}>Open loads</dt>
          <dd className="tabular-nums">{metrics.open_load_count}</dd>
        </div>
        <div>
          <dt className={metricLabel}>Last email</dt>
          <dd>{lastEmail(metrics.last_email_at)}</dd>
        </div>
        <div>
          <dt className={metricLabel}>Owner</dt>
          <dd className="text-vx-ink-2">{formatOwner(client.responsible_employee_id)}</dd>
        </div>
      </dl>
    </li>
  );
}

export function ClientsWorkspace({ slug }: ClientsWorkspaceProps) {
  const clients = useClientDashboards();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [risk, setRisk] = useState<RiskFilter>('all');
  const [activity, setActivity] = useState<ActivityFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rows = clients.data ?? emptyRows;
  const hasFilters = !!query || risk !== 'all' || activity !== 'all';
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter(({ client, risk: clientRisk, metrics }) => {
      if (risk !== 'all' && clientRisk.tier !== risk) return false;
      if (activity === 'with-email' && !metrics.last_email_at) return false;
      if (activity === 'without-email' && metrics.last_email_at) return false;
      return !term || [client.name, client.country, client.vat_id, client.email].join(' ').toLowerCase().includes(term);
    }).sort((a, b) => riskOrder[a.risk.tier] - riskOrder[b.risk.tier]
      || (b.metrics.last_email_at ?? '').localeCompare(a.metrics.last_email_at ?? '')
      || a.client.name.localeCompare(b.client.name));
  }, [rows, query, risk, activity]);

  const selected = rows.find(row => row.client.id === selectedId) ?? null;
  const blocked = rows.filter(row => row.risk.blocked).length;
  const openLoads = rows.reduce((total, row) => total + row.metrics.open_load_count, 0);

  const clearFilters = () => {
    setQuery('');
    setRisk('all');
    setActivity('all');
    search.current?.focus();
  };

  return (
    <section className="min-w-0 space-y-4">
      <header>
        <p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">CRM</p>
        <h1 className="text-vx-display font-semibold text-vx-ink">Clients</h1>
        <p className="mt-1 text-vx-body text-vx-ink-2">Select a client to review credit risk, sent mail and linked loads.</p>
      </header>
      {clients.isError ? (
        <VxEmptyState headingAs="h2" variant="error" title="Clients could not load" body="Try again to see the latest credit and activity data."
          onRetry={() => void clients.refetch()} />
      ) : clients.isLoading ? (
        <p role="status" className="py-10 text-vx-body text-vx-ink-2">Loading clients.</p>
      ) : !rows.length ? (
        <VxEmptyState headingAs="h2" variant="empty" title="No clients yet" body="Clients added to this workspace will appear here." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 [overflow-wrap:anywhere] min-[400px]:grid-cols-3 sm:gap-3">
            <VxKpiTile label="Clients" value={rows.length} className="max-sm:!p-2" />
            <VxKpiTile label="Credit blocks" value={blocked} className="max-sm:!p-2" />
            <VxKpiTile label="Open loads" value={openLoads} className="max-sm:!p-2" />
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" role="group" aria-label="Client filters">
            <VxSearchInput ref={search} value={query} onValueChange={setQuery} aria-label="Search clients"
              placeholder="Search clients" className="min-h-11" />
            <div className="grid grid-cols-2 gap-2">
              <select aria-label="Credit risk" value={risk} onChange={event => setRisk(event.target.value as RiskFilter)} className={filterStyle}>
                <option value="all">All risks</option>
                <option value="red">Blocked</option>
                <option value="amber">Warning</option>
                <option value="green">Low risk</option>
                <option value="unavailable">Unavailable</option>
              </select>
              <select aria-label="Email activity" value={activity} onChange={event => setActivity(event.target.value as ActivityFilter)} className={filterStyle}>
                <option value="all">All activity</option>
                <option value="with-email">Has sent mail</option>
                <option value="without-email">No sent mail</option>
              </select>
            </div>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-2 text-vx-body text-vx-ink-2">
            <p role="status">{filtered.length} of {rows.length} {rows.length === 1 ? 'client' : 'clients'}</p>
            {hasFilters && (
              <button type="button" onClick={clearFilters}
                className="min-h-11 rounded-vx-md px-2 font-semibold text-vx-ink underline underline-offset-4 hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent">
                Clear filters
              </button>
            )}
          </div>
          {filtered.length === 0 ? (
            <VxEmptyState headingAs="h2" variant="empty" title="No clients match these filters" body="Clear filters or try a different search." />
          ) : (
            <div className="lg:overflow-hidden lg:rounded-vx-lg lg:border lg:border-vx-line">
              <div aria-hidden="true" className={`${rowLayout} hidden border-b border-vx-line bg-vx-surface-2 py-2 text-vx-label font-semibold text-vx-ink-2 lg:grid`}>
                <span>Client</span>
                <span>Credit risk</span>
                <div className={metricLayout}>
                  <span>Credit used</span><span>Open loads</span><span>Last email</span><span>Owner</span>
                </div>
              </div>
              <ul aria-label="Clients" className="space-y-3 lg:space-y-0 lg:divide-y lg:divide-vx-line">
                {filtered.map(row => (
                  <ClientRow key={row.client.id} row={row} onSelect={() => setSelectedId(row.client.id)} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <ClientRiskDrawer client={selected} open={selected !== null} slug={slug} onClose={() => setSelectedId(null)} />
    </section>
  );
}
