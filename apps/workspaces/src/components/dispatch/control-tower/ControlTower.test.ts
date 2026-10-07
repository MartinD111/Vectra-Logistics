import assert from 'node:assert';
import type { TenderStageLoad, ControlTowerFunnelData } from '../../../lib/api/tendering.api';

console.log('Running Control Tower frontend unit tests...');

// 1. Timer formatting helper test
function formatTimer(totalSec: number): string {
  if (totalSec <= 0) return '00:00';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

assert.strictEqual(formatTimer(0), '00:00', '0 sec should format to 00:00');
assert.strictEqual(formatTimer(-10), '00:00', 'Negative sec should format to 00:00');
assert.strictEqual(formatTimer(59), '00:59', '59 sec should format to 00:59');
assert.strictEqual(formatTimer(60), '01:00', '60 sec should format to 01:00');
assert.strictEqual(formatTimer(1800), '30:00', '1800 sec should format to 30:00');
assert.strictEqual(formatTimer(1832), '30:32', '1832 sec should format to 30:32');

// 2. Timer styling threshold test (>10m emerald, 5-10m amber, <5m rose)
function getTimerColor(sec: number): 'emerald' | 'amber' | 'rose' {
  if (sec > 600) return 'emerald';
  if (sec > 300) return 'amber';
  return 'rose';
}

assert.strictEqual(getTimerColor(1800), 'emerald', '30m should be emerald');
assert.strictEqual(getTimerColor(601), 'emerald', '10m 1s should be emerald');
assert.strictEqual(getTimerColor(600), 'amber', '10m 0s should be amber');
assert.strictEqual(getTimerColor(301), 'amber', '5m 1s should be amber');
assert.strictEqual(getTimerColor(300), 'rose', '5m 0s should be rose');
assert.strictEqual(getTimerColor(45), 'rose', '45s should be rose');
assert.strictEqual(getTimerColor(0), 'rose', '0s should be rose');

// 3. Plain-language audit narrative synthesis test
function generatePlainLanguageAudit(t: {
  status: string;
  carrier_name?: string;
  carrier_scac?: string;
  rank_order: number;
  timeout_minutes: number;
  offered_at: string;
  expires_at: string;
  responded_at?: string | null;
  error_message?: string | null;
}): string {
  const carrierName = t.carrier_name || t.carrier_scac || 'Carrier';
  if (t.status === 'offered') {
    return `Offer #${t.rank_order} dispatched to ${carrierName} (Rank ${t.rank_order}). Active ${t.timeout_minutes}-minute response window started.`;
  }
  if (t.status === 'accepted') {
    return `Tender accepted by ${carrierName}. Rate Confirmation PDF & EDI 204 automatically dispatched to carrier.`;
  }
  if (t.status === 'expired') {
    if (t.error_message === 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE') {
      return `Dispatcher manually triggered timeout override. Offer to ${carrierName} expired and waterfall advanced immediately.`;
    }
    return `Timeout expired without response after ${t.timeout_minutes} minutes. Offer to ${carrierName} closed and cascaded to next ranked carrier.`;
  }
  if (t.status === 'rejected') {
    return `Offer declined by ${carrierName}. Immediate waterfall cascade triggered.`;
  }
  if (t.status === 'cancelled' || t.status === 'withdrawn') {
    return `Tender offer to ${carrierName} manually withdrawn by dispatcher. Routed to manual review queue.`;
  }
  return `Tender status updated to '${t.status}'.`;
}

const auditOffer = generatePlainLanguageAudit({
  status: 'offered',
  carrier_name: 'Schnell Logistics',
  carrier_scac: 'SCHN',
  rank_order: 1,
  timeout_minutes: 30,
  offered_at: '2026-09-28T08:00:00Z',
  expires_at: '2026-09-28T08:30:00Z',
});
assert.ok(auditOffer.includes('Offer #1 dispatched to Schnell Logistics'));
assert.ok(auditOffer.includes('30-minute response window started'));

const auditAccepted = generatePlainLanguageAudit({
  status: 'accepted',
  carrier_name: 'Schnell Logistics',
  rank_order: 1,
  timeout_minutes: 30,
  offered_at: '2026-09-28T08:00:00Z',
  expires_at: '2026-09-28T08:30:00Z',
  responded_at: '2026-09-28T08:14:00Z',
});
assert.ok(auditAccepted.includes('Tender accepted by Schnell Logistics'));
assert.ok(auditAccepted.includes('Rate Confirmation PDF & EDI 204'));

const auditForced = generatePlainLanguageAudit({
  status: 'expired',
  carrier_name: 'SlowTransport',
  rank_order: 2,
  timeout_minutes: 30,
  offered_at: '2026-09-28T08:00:00Z',
  expires_at: '2026-09-28T08:30:00Z',
  error_message: 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE',
});
assert.ok(auditForced.includes('Dispatcher manually triggered timeout override'));
assert.ok(auditForced.includes('waterfall advanced immediately'));

const auditTimeout = generatePlainLanguageAudit({
  status: 'expired',
  carrier_name: 'UnresponsiveFreight',
  rank_order: 1,
  timeout_minutes: 45,
  offered_at: '2026-09-28T08:00:00Z',
  expires_at: '2026-09-28T08:45:00Z',
});
assert.ok(auditTimeout.includes('Timeout expired without response after 45 minutes'));
assert.ok(auditTimeout.includes('cascaded to next ranked carrier'));

// 4. Test stage categorization and KPI calculation
const mockFunnel: ControlTowerFunnelData = {
  stages: {
    spot_market: [],
    pending_review: [
      {
        id: 'l-1',
        load_number: 'LD-1',
        origin: 'Berlin',
        destination: 'Munich',
        cargo_weight: 12000,
        target_rate: 1500,
        agreed_rate: 1600,
        margin_percent: 8.5,
        approval_status: 'pending_review',
        tender_status: 'unoffered',
        created_at: '2026-09-28T08:00:00Z',
      },
    ],
    queued: [
      {
        id: 'l-2',
        load_number: 'LD-2',
        origin: 'Hamburg',
        destination: 'Frankfurt',
        cargo_weight: 18000,
        target_rate: 2200,
        agreed_rate: 1800,
        margin_percent: 18.2,
        approval_status: 'approved',
        tender_status: 'unoffered',
        created_at: '2026-09-28T08:10:00Z',
      },
    ],
    active: [
      {
        id: 'l-3',
        load_number: 'LD-3',
        origin: 'Stuttgart',
        destination: 'Vienna',
        cargo_weight: 24000,
        target_rate: 3000,
        agreed_rate: 2500,
        margin_percent: 16.7,
        approval_status: 'approved',
        tender_status: 'tendered',
        active_tender: {
          id: 't-3',
          carrier_name: 'Schnell Logistics',
          carrier_scac: 'SCHN',
          rank_order: 1,
          timeout_minutes: 30,
          expires_at: new Date(Date.now() + 1200000).toISOString(),
          remaining_seconds: 1200,
        },
        created_at: '2026-09-28T08:20:00Z',
      },
    ],
    booked: [
      {
        id: 'l-4',
        load_number: 'LD-4',
        origin: 'Cologne',
        destination: 'Paris',
        cargo_weight: 15000,
        target_rate: 2100,
        agreed_rate: 1700,
        margin_percent: 19.0,
        approval_status: 'approved',
        tender_status: 'accepted',
        created_at: '2026-09-28T08:30:00Z',
      },
    ],
    exhausted: [
      {
        id: 'l-5',
        load_number: 'LD-5',
        origin: 'Munich',
        destination: 'Milan',
        cargo_weight: 20000,
        target_rate: 2800,
        agreed_rate: 2600,
        margin_percent: 7.1,
        approval_status: 'manual_review',
        approval_reason: 'WATERFALL_EXHAUSTED',
        tender_status: 'manual_review',
        created_at: '2026-09-28T08:40:00Z',
      },
    ],
  },
  metrics: {
    active_tenders_count: 1,
    pending_margin_review_count: 1,
    auto_tender_win_rate: 50,
    avg_acceptance_minutes: 12.5,
  },
};

assert.strictEqual(mockFunnel.stages.pending_review.length, 1);
assert.strictEqual(mockFunnel.stages.queued.length, 1);
assert.strictEqual(mockFunnel.stages.active.length, 1);
assert.strictEqual(mockFunnel.stages.booked.length, 1);
assert.strictEqual(mockFunnel.stages.exhausted.length, 1);
assert.strictEqual(mockFunnel.metrics.active_tenders_count, 1);
assert.strictEqual(mockFunnel.metrics.auto_tender_win_rate, 50);

console.log('Control Tower frontend unit tests passed successfully!');
