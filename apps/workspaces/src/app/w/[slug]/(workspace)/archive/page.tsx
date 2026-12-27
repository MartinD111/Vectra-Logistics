'use client';

import { useState, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Archive,
  Download,
  FileText,
  Truck,
  Users,
  Calendar,
  ChevronRight,
} from 'lucide-react';
import {
  VxBadge,
  VxButton,
  VxCard,
  VxDrawer,
  VxEmptyState,
  VxInput,
  VxSearchInput,
  VxSelect,
  VxSkeleton,
} from '@vectra/ui';
import { marketplaceApi, type ArchiveLog } from '@vectra/data';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

function fmtCurrency(n: number | null | undefined): string {
  if (n == null) return '—';
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n);
}

function parseCity(address: string | undefined): string {
  if (!address) return '—';
  return address.split(',')[0]?.trim() ?? '—';
}

function driverName(log: ArchiveLog): string {
  if (log.driver_name) return log.driver_name;
  const parts = [log.driver_first_name, log.driver_last_name].filter(Boolean);
  return parts.length ? parts.join(' ') : '—';
}

// ── Status badge ──────────────────────────────────────────────────────────────

const STATUS_CFG: Record<string, { label: string; badgeCls: string; dotCls: string }> = {
  completed: {
    label: 'Completed',
    badgeCls: 'bg-vx-st-delivered-bg text-vx-st-delivered-fg',
    dotCls: 'bg-vx-st-delivered-dot',
  },
  delivered: {
    label: 'Delivered',
    badgeCls: 'bg-vx-st-delivered-bg text-vx-st-delivered-fg',
    dotCls: 'bg-vx-st-delivered-dot',
  },
  cancelled: {
    label: 'Cancelled',
    badgeCls: 'bg-vx-risk-r-bg text-vx-risk-r-fg',
    dotCls: 'bg-vx-risk-r-dot',
  },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status?.toLowerCase()] ?? {
    label: status ?? '—',
    badgeCls: 'bg-vx-st-open-bg text-vx-st-open-fg',
    dotCls: 'bg-vx-st-open-dot',
  };
  return (
    <VxBadge className={`gap-1.5 rounded-vx-full px-2.5 py-0.5 ${cfg.badgeCls}`}>
      <span className={`h-1.5 w-1.5 rounded-vx-full ${cfg.dotCls}`} aria-hidden="true" />
      {cfg.label}
    </VxBadge>
  );
}

// ── Settlement badge ──────────────────────────────────────────────────────────

const SETTLEMENT_CFG: Record<string, string> = {
  pending: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
  approved: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  paid: 'bg-vx-risk-g-bg text-vx-risk-g-fg',
};

function SettlementBadge({ status }: { status: string | null }) {
  if (!status) return <span className="text-vx-label text-vx-ink-3">—</span>;
  const cls = SETTLEMENT_CFG[status] ?? 'bg-vx-surface-2 text-vx-ink-2';
  return (
    <VxBadge className={`rounded-vx-full px-2.5 py-0.5 capitalize ${cls}`}>
      {status}
    </VxBadge>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="border-b border-vx-line">
      {[40, 30, 18, 22, 20, 18, 15].map((w, i) => (
        <td key={i} className="px-4 py-3.5">
          <VxSkeleton height={16} width={`${w}%`} />
        </td>
      ))}
    </tr>
  );
}

// ── Detail drawer ─────────────────────────────────────────────────────────────

function DetailDrawer({ log, onClose }: { log: ArchiveLog | null; onClose: () => void }) {
  const title = log ? `${parseCity(log.pickup_address)} → ${parseCity(log.delivery_address)}` : 'Archive Record';
  const footer = log ? (
    <div className="flex flex-col gap-2">
      {log.cmr_document_url ? (
        <a
          href={log.cmr_document_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-vx-md bg-vx-accent px-4 py-2.5 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download CMR Document
        </a>
      ) : (
        <div className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-vx-md border border-vx-line bg-vx-surface-2 px-4 py-2.5 text-vx-body font-semibold text-vx-ink-3">
          <FileText className="h-4 w-4" aria-hidden="true" />
          No CMR document attached
        </div>
      )}
      <VxButton
        type="button"
        variant="secondary"
        size="lg"
        leftIcon={<FileText className="h-4 w-4" />}
        className="w-full"
      >
        View Settlement Report
      </VxButton>
    </div>
  ) : undefined;

  return (
    <VxDrawer open={log !== null} onClose={onClose} title={title} width="md" footer={footer}>
      {log && (
        <div className="space-y-5">
          <div>
            <p className="font-mono text-vx-label uppercase tracking-wider text-vx-accent">Archive Record</p>
            <p className="mt-0.5 font-mono text-vx-label text-vx-ink-2">
              {log.load_number ? `Load ${log.load_number}` : `${log.shipment_id.slice(0, 8)}…`}
            </p>
          </div>

          {/* Route preview card */}
          <div className="relative flex h-44 w-full items-center justify-center overflow-hidden rounded-vx-lg border border-vx-line bg-vx-surface-2">
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 176" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M 80 140 C 140 70, 260 110, 320 40"
                stroke="var(--vx-accent)"
                strokeWidth="2"
                strokeDasharray="6 4"
                fill="none"
                opacity="0.7"
              />
              <circle cx="80" cy="140" r="5" fill="var(--vx-risk-g-dot)" />
              <circle cx="320" cy="40" r="5" fill="var(--vx-risk-r-dot)" />
            </svg>
            <div className="absolute bottom-3 left-4 max-w-[45%] truncate font-mono text-vx-label text-vx-risk-g-fg">
              {log.pickup_address}
            </div>
            <div className="absolute right-4 top-3 max-w-[45%] truncate text-right font-mono text-vx-label text-vx-risk-r-fg">
              {log.delivery_address}
            </div>
            <span className="text-vx-label font-semibold text-vx-ink-3">Final Route</span>
          </div>

          {/* Shipment details */}
          <Section label="Shipment">
            <DetailRow label="Status"><StatusBadge status={log.final_status} /></DetailRow>
            <DetailRow label="Archived">{fmt(log.archived_at)}</DetailRow>
            <DetailRow label="Cargo type">{log.cargo_type ?? '—'}</DetailRow>
            <DetailRow label="Weight">
              {log.cargo_weight_kg != null ? `${log.cargo_weight_kg.toLocaleString()} kg` : '—'}
            </DetailRow>
          </Section>

          {/* Crew */}
          <Section label="Crew">
            <DetailRow label="Driver">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-vx-accent" aria-hidden="true" />
                {driverName(log)}
              </span>
            </DetailRow>
            <DetailRow label="Vehicle">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Truck className="h-3.5 w-3.5 text-vx-accent" aria-hidden="true" />
                {log.vehicle_license_plate ?? '—'}
              </span>
            </DetailRow>
          </Section>

          {/* Financials */}
          <Section label="Settlement">
            <DetailRow label="Final rate">{fmtCurrency(log.final_rate_eur)}</DetailRow>
            <DetailRow label="Settlement">{fmtCurrency(log.settlement_amount)}</DetailRow>
            <DetailRow label="Status"><SettlementBadge status={log.settlement_status} /></DetailRow>
          </Section>
        </div>
      )}
    </VxDrawer>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="font-mono text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">{label}</p>
      <div className="divide-y divide-vx-line rounded-vx-md border border-vx-line bg-vx-surface-2">
        {children}
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-vx-label text-vx-ink-2">{label}</span>
      <span className="text-right text-vx-label font-semibold text-vx-ink">{children}</span>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ArchivePage() {
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [driverFilter, setDriver] = useState('');
  const [vehicleFilter, setVehicle] = useState('');
  const [selected, setSelected] = useState<ArchiveLog | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shipment-history'],
    queryFn: () => marketplaceApi.getShipmentHistory(),
    staleTime: 60_000,
  });

  // ── Derived filter options ─────────────────────────────────────────────────

  const drivers = useMemo(() => {
    const names = (data ?? [])
      .map((l) => driverName(l))
      .filter((n) => n !== '—');
    return Array.from(new Set(names)).sort();
  }, [data]);

  const vehicles = useMemo(() => {
    const plates = (data ?? [])
      .map((l) => l.vehicle_license_plate)
      .filter((p): p is string => p !== null);
    return Array.from(new Set(plates)).sort();
  }, [data]);

  // ── Filter logic ──────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    let list = data ?? [];
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((l) =>
        l.pickup_address?.toLowerCase().includes(q) ||
        l.delivery_address?.toLowerCase().includes(q) ||
        l.cargo_type?.toLowerCase().includes(q) ||
        l.load_number?.toLowerCase().includes(q),
      );
    }
    if (fromDate) list = list.filter((l) => l.archived_at >= fromDate);
    if (toDate) list = list.filter((l) => l.archived_at <= `${toDate}T23:59:59`);
    if (driverFilter) list = list.filter((l) => driverName(l) === driverFilter);
    if (vehicleFilter) list = list.filter((l) => l.vehicle_license_plate === vehicleFilter);
    return list;
  }, [data, search, fromDate, toDate, driverFilter, vehicleFilter]);

  const hasFilters = Boolean(search || fromDate || toDate || driverFilter || vehicleFilter);

  const resetFilters = () => {
    setSearch('');
    setFromDate('');
    setToDate('');
    setDriver('');
    setVehicle('');
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex min-h-full flex-col bg-vx-canvas text-vx-ink">
      {/* Header */}
      <header className="border-b border-vx-line bg-vx-surface px-6 pb-6 pt-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-1 font-mono text-vx-label font-semibold uppercase tracking-wider text-vx-accent">
              VECTRA Workspace
            </p>
            <h1 className="flex items-center gap-2 text-vx-display font-semibold text-vx-ink">
              <Archive className="h-6 w-6 text-vx-ink-2" aria-hidden="true" />
              Logistics Archive
            </h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              Complete history of delivered and completed shipments
            </p>
          </div>
          <VxBadge variant="neutral" className="font-mono tabular-nums">
            {isLoading ? '—' : filtered.length} record{filtered.length !== 1 ? 's' : ''}
          </VxBadge>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-6 py-5">
        {/* Filters */}
        <VxCard padding="md" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <VxSearchInput
              aria-label="Search archive"
              size="lg"
              value={search}
              onValueChange={setSearch}
              placeholder="Search cities, cargo type, load number…"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-vx-ink-2" aria-hidden="true" />
            <div className="w-40">
              <VxInput
                aria-label="From date"
                type="date"
                size="lg"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <span className="text-vx-label text-vx-ink-3">to</span>
            <div className="w-40">
              <VxInput
                aria-label="To date"
                type="date"
                size="lg"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>

          {drivers.length > 0 && (
            <div className="w-44">
              <VxSelect
                aria-label="Filter by driver"
                size="lg"
                value={driverFilter}
                onChange={(e) => setDriver(e.target.value)}
              >
                <option value="">All Drivers</option>
                {drivers.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </VxSelect>
            </div>
          )}

          {vehicles.length > 0 && (
            <div className="w-44">
              <VxSelect
                aria-label="Filter by vehicle"
                size="lg"
                value={vehicleFilter}
                onChange={(e) => setVehicle(e.target.value)}
              >
                <option value="">All Vehicles</option>
                {vehicles.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </VxSelect>
            </div>
          )}

          {hasFilters && (
            <VxButton type="button" variant="secondary" size="lg" onClick={resetFilters}>
              Clear filters
            </VxButton>
          )}
        </VxCard>

        {/* Table */}
        <VxCard variant="raised" className="flex-1 overflow-x-auto p-0">
          <table className="w-full min-w-[780px] border-collapse">
            <thead>
              <tr className="border-b border-vx-line bg-vx-surface-2">
                {['Route', 'Driver', 'Vehicle', 'Archived', 'Rate', 'Settlement', ''].map((h) => (
                  <th
                    key={h || 'actions'}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-left font-mono text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading && Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}

              {isError && (
                <tr>
                  <td colSpan={7} className="px-4 py-8">
                    <VxEmptyState
                      variant="error"
                      headingAs="h2"
                      title="Failed to load archive"
                      body="We could not fetch your completed shipment history. Please try again."
                      onRetry={() => void refetch()}
                    />
                  </td>
                </tr>
              )}

              {!isLoading && !isError && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8">
                    <VxEmptyState
                      variant="empty"
                      headingAs="h2"
                      icon={<Archive className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
                      title="No archived shipments"
                      body={hasFilters ? 'Adjust your search or date filters to view archived shipments.' : 'Completed deliveries will appear here.'}
                      action={
                        hasFilters ? (
                          <VxButton type="button" variant="secondary" onClick={resetFilters}>
                            Reset filters
                          </VxButton>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              )}

              {!isLoading && !isError && filtered.map((log) => (
                <tr
                  key={log.id}
                  tabIndex={0}
                  onClick={() => setSelected(log)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(log);
                    }
                  }}
                  className="group cursor-pointer border-b border-vx-line transition-colors hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-vx-accent"
                >
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5 text-vx-body font-semibold text-vx-ink">
                      <span className="h-2 w-2 shrink-0 rounded-vx-full bg-vx-risk-g-dot" aria-hidden="true" />
                      {parseCity(log.pickup_address)}
                      <span className="mx-0.5 text-vx-ink-3">→</span>
                      <span className="h-2 w-2 shrink-0 rounded-vx-full bg-vx-risk-r-dot" aria-hidden="true" />
                      {parseCity(log.delivery_address)}
                    </div>
                    <div className="mt-0.5 text-vx-label capitalize text-vx-ink-2">{log.cargo_type ?? ''}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5 text-vx-body text-vx-ink-2">
                      <Users className="h-3.5 w-3.5 shrink-0 text-vx-accent" aria-hidden="true" />
                      {driverName(log)}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-vx-body text-vx-ink-2">
                      <Truck className="h-3.5 w-3.5 shrink-0 text-vx-accent" aria-hidden="true" />
                      {log.vehicle_license_plate ?? '—'}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-vx-label text-vx-ink-2">
                    {fmt(log.archived_at)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-vx-body font-semibold tabular-nums text-vx-ink">
                    {fmtCurrency(log.final_rate_eur)}
                  </td>
                  <td className="px-4 py-3.5">
                    <SettlementBadge status={log.settlement_status} />
                  </td>
                  <td className="px-4 py-3.5 text-right text-vx-ink-3 transition-colors group-hover:text-vx-ink">
                    <div className="flex items-center justify-end gap-2">
                      {log.cmr_document_url && (
                        <a
                          href={log.cmr_document_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-vx-sm px-2 py-1 text-vx-label font-semibold text-vx-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          CMR
                        </a>
                      )}
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </VxCard>

        {/* Footer */}
        {!isLoading && filtered.length > 0 && (
          <div className="flex items-center justify-between py-1 text-vx-label text-vx-ink-2">
            <span>{filtered.length} record{filtered.length !== 1 ? 's' : ''} shown</span>
            <span>Click any row for full detail</span>
          </div>
        )}
      </div>

      <DetailDrawer log={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
