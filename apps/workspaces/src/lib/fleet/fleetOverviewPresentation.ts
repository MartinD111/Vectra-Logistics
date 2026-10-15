import type {
  FleetOverview,
  FleetOverviewDriver,
  FleetOverviewEvidence,
  FleetOverviewVehicle,
} from '../api/fleet.api';

export type FleetOverviewDisplayState = 'loading' | 'failed' | 'live' | 'demo' | 'empty' | 'stale' | 'unavailable';
export type FleetPresentationRole = 'status' | 'alert' | 'progressbar';

export interface FleetOverviewPresentation {
  state: FleetOverviewDisplayState;
  label: string;
  detail: string;
  role: FleetPresentationRole;
  summaryEligible: boolean;
  observedAt: string | null;
}

export interface FleetHealthPresentation extends FleetOverviewPresentation {
  meterEligible: boolean;
  meterValue: number | null;
}

export interface FleetDriverEvidencePresentation extends FleetOverviewPresentation {
  value: number | null;
  statusEligible: boolean;
  warningCount: number | null;
}

export interface FleetOverviewQueryState {
  data?: FleetOverview | null;
  isLoading: boolean;
  error: unknown | null;
}

const stateCopy: Record<FleetOverviewDisplayState, { label: string; detail: string; role: FleetPresentationRole }> = {
  loading: { label: 'Loading fleet evidence', detail: 'Fleet evidence is being requested.', role: 'status' },
  failed: { label: 'Fleet evidence could not be loaded', detail: 'Refresh to retry the authoritative fleet overview.', role: 'alert' },
  live: { label: 'Verified live evidence', detail: 'Current persisted provider evidence is available.', role: 'status' },
  demo: { label: 'Demo evidence', detail: 'Demo telemetry is not operational evidence.', role: 'status' },
  empty: { label: 'No persisted evidence', detail: 'No matching persisted evidence is present.', role: 'status' },
  stale: { label: 'Stale evidence', detail: 'Verified evidence is older than the operational freshness window.', role: 'status' },
  unavailable: { label: 'Evidence unavailable', detail: 'Operational evidence cannot be confirmed.', role: 'alert' },
};

function presentation(
  state: FleetOverviewDisplayState,
  detail?: string | null,
  observedAt: string | null = null,
): FleetOverviewPresentation {
  const copy = stateCopy[state];
  return {
    state,
    label: copy.label,
    detail: detail || copy.detail,
    role: copy.role,
    summaryEligible: state === 'live',
    observedAt,
  };
}

function evidencePresentation(evidence: unknown): FleetOverviewPresentation {
  if (!evidence || typeof evidence !== 'object') return presentation('unavailable', 'Evidence contract is unavailable.');
  const record = evidence as Partial<FleetOverviewEvidence>;
  const observedAt = typeof record.observed_at === 'string' ? record.observed_at : null;
  const detail = typeof record.reason === 'string' ? record.reason : null;
  switch (record.provenance) {
    case 'live': return presentation('live', detail, observedAt);
    case 'demo': return presentation('demo', detail, observedAt);
    case 'empty': return presentation('empty', detail, observedAt);
    case 'stale': return presentation('stale', detail, observedAt);
    default: return presentation('unavailable', detail, observedAt);
  }
}

/** Maps query lifecycle to text-backed overview semantics without inferring operational truth. */
export function presentFleetOverview(query: FleetOverviewQueryState): FleetOverviewPresentation {
  if (query.isLoading) return presentation('loading');
  if (query.error) return presentation('failed');
  const vehicle = query.data?.vehicles[0];
  return vehicle ? evidencePresentation(vehicle.telemetry) : presentation('empty', 'No fleet vehicles are present in this workspace.');
}

/** A VxMeter is eligible only for a numeric, server-authorized available health value. */
export function presentFleetHealth(vehicle: Pick<FleetOverviewVehicle, 'health' | 'telemetry'> | null | undefined): FleetHealthPresentation {
  const evidence = evidencePresentation(vehicle?.telemetry);
  const health = vehicle?.health;
  const meterEligible = evidence.state === 'live'
    && health?.state === 'available'
    && typeof health.percent === 'number'
    && Number.isFinite(health.percent);
  if (!meterEligible) {
    return { ...evidence, meterEligible: false, meterValue: null, role: evidence.role };
  }
  return {
    ...presentation('live', health.reason, evidence.observedAt),
    meterEligible: true,
    meterValue: health.percent,
    role: 'progressbar',
  };
}

function presentDriverEvidence(
  evidence: unknown,
  kind: 'compliance' | 'safety' | 'warnings',
): FleetDriverEvidencePresentation {
  const base = evidencePresentation(evidence);
  const record = evidence && typeof evidence === 'object' ? evidence as Record<string, unknown> : null;
  const available = base.state === 'live';
  const numericValue = record && typeof record.value === 'number' && Number.isFinite(record.value) ? record.value : null;
  const score = record && typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : null;
  const count = record && typeof record.count === 'number' && Number.isFinite(record.count) ? record.count : null;
  const value = kind === 'compliance' ? numericValue : kind === 'safety' ? score : count;
  return {
    ...base,
    value: available ? value : null,
    warningCount: available && kind === 'warnings' ? count : null,
    statusEligible: available && value !== null,
  };
}

export function presentDriverCompliance(driver: Pick<FleetOverviewDriver, 'compliance'> | null | undefined): FleetDriverEvidencePresentation {
  return presentDriverEvidence(driver?.compliance, 'compliance');
}

export function presentDriverSafety(driver: Pick<FleetOverviewDriver, 'safety'> | null | undefined): FleetDriverEvidencePresentation {
  return presentDriverEvidence(driver?.safety, 'safety');
}

export function presentDriverWarnings(driver: Pick<FleetOverviewDriver, 'warnings'> | null | undefined): FleetDriverEvidencePresentation {
  return presentDriverEvidence(driver?.warnings, 'warnings');
}
