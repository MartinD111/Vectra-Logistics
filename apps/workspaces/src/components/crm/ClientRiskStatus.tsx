'use client';

import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type { ClientRiskDisplay } from '@/lib/api/crm.api';

const euros = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' });

export function formatClientMoney(value: number | null): string {
  return value !== null && Number.isFinite(value) ? euros.format(value) : 'Unavailable';
}

const styles = {
  green: { label: 'Low risk', icon: CheckCircle2, tone: 'bg-vx-risk-g-bg text-vx-risk-g-fg' },
  amber: { label: 'Warning', icon: AlertTriangle, tone: 'bg-vx-risk-a-bg text-vx-risk-a-fg' },
  red: { label: 'Blocked', icon: ShieldAlert, tone: 'bg-vx-risk-r-bg text-vx-risk-r-fg' },
  unavailable: { label: 'Unavailable', icon: HelpCircle, tone: 'bg-vx-surface-2 text-vx-ink' },
};

/** Static evidence, including the server reason, so the row needs only one tab stop. */
export function ClientRiskStatus({ risk }: { risk: ClientRiskDisplay }) {
  const { label, icon: Icon, tone } = styles[risk.tier];
  return (
    <span className="block min-w-0 [overflow-wrap:anywhere]">
      <span className={`inline-flex items-center gap-1.5 rounded-vx-sm px-2 py-1 text-vx-label font-semibold ${tone}`}>
        <Icon size={15} aria-hidden="true" />
        {label}
      </span>
      <span className="mt-1 block text-vx-label text-vx-ink">{risk.reason}</span>
    </span>
  );
}
